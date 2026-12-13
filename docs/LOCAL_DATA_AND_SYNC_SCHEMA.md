# Thiết Kế Cấu Trúc Dữ Liệu Cục Bộ & Cơ Chế Đồng Bộ Hóa Đám Mây (Local Schema & Cloud Sync Protocol)

> **Cơ sở dữ liệu IndexedDB:** `nongtro-offline-sync-v1` (Version 3)  
> **Bộ đệm Cloud Firestore:** `persistentLocalCache` + `persistentMultipleTabManager` (50 MB, Database ID: `ai-studio-nngtrxanhaitrllm-a32bc191-8d9b-4489-88f3-816df283d580`)  
> **Phạm vi nghiệp vụ:** **Thông tin cây trồng** (`MyGardenView` + `HandsFreeVoiceAssistant`), **Nhật ký canh tác** (`GrowthJournalView`), **Nhận diện cây trồng** (`PlantIdentifyView`), và **Hướng dẫn & Lịch chăm sóc** (`LibraryGuidesView` + `AutoCarePlannerView`).

---

## 1. Kiến Trúc Lưu Trữ Cục Bộ 6 Store Trong IndexedDB (`nongtro-offline-sync-v1` v3)

Để tránh lỗi đầy bộ nhớ đồng bộ (`QuotaExceededError` của `localStorage` giới hạn ~5 MB) và giữ UI mượt khi lưu dữ liệu vườn lớn cùng ảnh chụp lá ngoài vườn, toàn bộ dữ liệu nghiệp vụ ngoại tuyến được tách thành **6 Object Stores** bất đồng bộ trong IndexedDB:

| Tên Object Store | `keyPath` & Indexes | Mục đích & Tính năng phụ trách | Đồng bộ Đám Mây Đích |
| :--- | :--- | :--- | :--- |
| **`localPlants`** | `id` · Indexes: `by_species`, `by_updatedAt` | Lưu **Thông tin cây trồng** trong vườn (tên, giống, vị trí, chu kỳ tưới, lịch sử độ ẩm 14 ngày, `careLogs`, `growthHistory`). | `/api/care-plans` (Cloud SQL) & Firestore `growthJournals` |
| **`localJournals`** | `id` · Indexes: `by_plantId`, `by_entryDate` | Lưu **Nhật ký canh tác** tạo khi mất mạng (ghi chú, chiều cao, số lá, độ ẩm đất, ảnh nén `<= 220 KB`, thẻ tag). | Firestore `/growthJournals/{docId}` |
| **`offlineCareGuides`** | `id` (`'care_guides_snapshot'`) | Lưu **Hướng dẫn chăm sóc** ngoại tuyến: bách khoa bệnh hại, video hướng dẫn, danh sách bookmark, `carePlans` và `careTasks`. | REST `/api/care-plans` & `/api/care-tasks` (Cloud SQL) |
| **`offlineScans`** | `id` · Index: `by_status` | Lưu kết quả sàng lọc quang phổ 0-network (`64×64` RGB/HSL) và trạng thái chờ AI tinh chỉnh cho **Nhận diện cây trồng**. | `/api/gemini/plant-vision` & Firestore `diagnoses` |
| **`mediaBlobs`** | `id` · Index: `by_createdAt` | Tách dữ liệu ảnh nhị phân/DataURL khỏi JSON bản ghi để giảm chi phí đọc/ghi và bảo toàn ảnh gốc khi mạng 2G/3G yếu. | Đính kèm khi flush `plantScan` / `growthJournal` |
| **`outbox`** | `id` · Indexes: `by_createdAt`, `by_status` | Hàng đợi đột biến chuẩn hóa theo **Outbox Pattern**, lưu thứ tự nhân quả, khóa chống trùng lặp `clientMutationId` và lịch thử lại Backoff. | Bộ xả tuần tự (`syncOfflineOutbox`) |

> **Vai trò bổ trợ của `localStorage` (< 100 KB):** Chỉ lưu cấu hình cực nhẹ (`theme`, `language`, `nongtro_last_cloud_sync_at`, `nongtro_voicespeed`, bản sao dự phòng khi trình duyệt chặn IndexedDB).

---

## 2. Đặc Tả Cấu Trúc Dữ Liệu Chi Tiết (TypeScript Schema)

### 2.1 Nhận Diện Cây Trồng Ngoại Tuyến (`offlineScans` & `mediaBlobs`)

```typescript
interface ChromaticMetrics {
  chlorophyllGreenPct: number; // % điểm ảnh diệp lục (Hue 72°-165°)
  chlorosisYellowPct: number;  // % vùng ngả vàng thiếu chất (Hue 38°-71°)
  necroticBrownPct: number;    // % đốm nâu/hoại tử (Hue 8°-38°)
  palePatchPct: number;        // % phấn trắng / rệp sáp
  avgBrightnessPct: number;
  sampledPixels: number;       // 4096 (lưới 64x64)
}

interface OfflineScanRecord {
  id: string;                  // 'scan_<timestamp>_<rand>'
  clientMutationId?: string;   // Khóa chống trùng lặp gửi tới Outbox
  createdAtMs: number;
  focusPart: string;           // 'whole' | 'leaf' | 'flower' | 'fruit' | 'stem'
  userHint?: string;           // Từ khóa gợi ý từ nông dân
  thumbnailDataUrl?: string;   // JPEG <= 145 KB để hiển thị ngay không cần mạng
  chromaticMetrics: ChromaticMetrics;
  offlinePlantName: string;
  offlineDiseaseName: string;
  offlineSeverity: 'Khỏe mạnh' | 'Nhẹ' | 'Trung bình' | 'Nghiêm trọng';
  status: 'queued_for_ai' | 'refined_by_ai';
  refinedResult?: Record<string, unknown>; // Dữ liệu trả về từ Gemini Vision
  syncedAtMs?: number;
}

interface OfflineMediaBlobRecord {
  id: string;                  // 'media_<scanId>'
  dataUrl: string;             // Ảnh JPEG nén <= 220 KB
  mimeType: string;
  sizeBytes: number;
  createdAtMs: number;
}
```

### 2.2 Nhật Ký Canh Tác Ngoại Tuyến (`localJournals` & Firestore `growthJournals`)

```typescript
interface OfflinePendingJournalRecord {
  id: string;                  // 'offline_jrn_<timestamp>_<rand>'
  clientMutationId: string;    // Idempotency Key chống ghi trùng
  ownerId: string;             // Firebase Auth UID hoặc 'local_offline'
  plantId: string;             // Mã cây trồng (khớp nhãn QR)
  plantName: string;
  entryDate: string;           // 'YYYY-MM-DD'
  notes: string;               // Nội dung canh tác / giọng nói STT (<= 2000 ký tự)
  observations?: string;
  vitalityStatus: 'thriving' | 'flowering' | 'steady' | 'needs_care';
  weatherSnapshot?: string;    // VD: 'TP.HCM · 31°C · 74%'
  heightCm?: number;
  leafCount?: number;
  soilMoisturePercent?: number;
  photoDataUrl?: string;       // JPEG nén <= 220 KB (khớp firebase-blueprint.json)
  tags?: string[];
  createdAtMs: number;
  updatedAtMs: number;
  pendingCloudSync: true;      // Đánh dấu trên UI "Chờ đồng bộ mây"
}
```

### 2.3 Hướng Dẫn Chăm Sóc & Lịch Canh Tác (`offlineCareGuides`)

```typescript
interface OfflineCareGuidePack {
  id: 'care_guides_snapshot';
  diseases: DiseaseEncyclopediaItem[]; // Bách khoa bệnh hại & phác đồ sinh học
  videos: VideoGuideItem[];            // Hướng dẫn kỹ thuật từng bước
  stations: AgriStation[];             // Trạm khuyến nông & cửa hàng vật tư
  bookmarkedIds: string[];             // Danh sách bệnh ưu tiên ghim ngoại tuyến
  carePlans: CarePlan[];               // Phác đồ chăm sóc (tưới, bón, tỉa, kiểm tra sâu)
  careTasks: CareTask[];               // Công việc chăm sóc theo ngày (pending/completed)
  updatedAtMs: number;
}
```

### 2.4 Thông Tin Cây Trồng & Hàng Đợi Đột Biến Đồng Bộ (`localPlants` & `outbox`)

```typescript
interface OfflinePlantRecord extends Plant {
  updatedAtMs: number;
  pendingCloudSync?: boolean;
}

interface QueuedPlantSyncPayload {
  plantId: string;
  action: 'create' | 'water' | 'fertilize' | 'moisture' | 'update';
  plantName: string;
  species: string;
  location: string;
  sunlight: string;
  wateringFrequencyDays: number;
  fertilizingFrequencyDays: number;
  soilMoisturePercent: number;
  notes: string;
  occurredAtIso: string;
}

type OutboxMutationKind =
  | 'plantSync'         // Ưu tiên nhân quả 1 (cây mới / tưới / bón phân / độ ẩm)
  | 'carePlan'          // Ưu tiên nhân quả 2 (tạo phác đồ cha)
  | 'growthJournal'     // Ưu tiên 3 (ghi nhật ký canh tác)
  | 'careTaskComplete'  // Ưu tiên 4 (đánh dấu hoàn thành công việc chăm sóc)
  | 'diagnosisRecord'   // Ưu tiên 5 (lưu hồ sơ bệnh lên Firestore)
  | 'plantScan';        // Ưu tiên 6 (gửi ảnh nặng tinh chỉnh AI đám mây)

interface OutboxMutationItem {
  id: string;
  clientMutationId: string; // Gửi qua header 'X-Idempotency-Key'
  kind: OutboxMutationKind;
  entityLabel: string;
  payload: unknown;
  payloadKb: number;
  createdAtMs: number;
  attempts: number;
  nextRetryAtMs?: number;   // min(300_000, 1000 * 2^attempts)
  status: 'pending' | 'syncing' | 'failed';
  lastError?: string;
}
```

---

## 3. Cơ Chế Đồng Bộ Hóa Hai Chiều (Bidirectional Sync Engine)

1. **Pull Sync (Đọc ưu tiên cục bộ & làm mới nền):**
   - `firebase.ts` dùng `persistentLocalCache` để đọc ngay snapshot `growthJournals`, `diagnoses`, `users` từ đĩa nội bộ ngay cả khi mở trang ngoại tuyến.
   - `AutoCarePlannerView` & `LibraryGuidesView` nạp tức thì từ `offlineCareGuides` + `CacheStorage` (`nongtro-offline-media-v1`) trước, sau đó tự tải delta mới nhất từ `/api/care-plans`, `/api/care-tasks` khi có mạng.
2. **Push Sync (Xả Outbox tuần tự theo quan hệ nhân quả):**
   - **Sự kiện kích hoạt:** `window` `'online'`, tắt mô phỏng offline, `document` `'visibilitychange'` (foreground), `window` `'focus'`, thay đổi trạng thái đăng nhập Firebase Auth, hoặc người dùng bấm đồng bộ thủ công trên Header.
   - **Khóa chống trùng & Mutex:** Biến `syncInFlight` ngăn 2 tiến trình xả trùng nhau; mỗi mutation gắn `X-Idempotency-Key: clientMutationId`.
   - **Thứ tự nhân quả (`CAUSAL_PRIORITY`):** Đẩy `carePlan` (1) trước `careTaskComplete` (3) và `growthJournal` (2); ảnh dung lượng lớn `plantScan` (5) chạy cuối cùng để đảm bảo nhật ký và công việc nông nghiệp luôn lên đám mây trước khi mạng 2G/3G rớt lại.
   - **Bảo vệ trạng thái kết thúc (Terminal-State Guard):** Với Firestore `diagnoses`, nếu hồ sơ trên server đã ở trạng thái `resolved`, bản ghi sửa đổi offline cũ hơn không ghi đè để tuân thủ `firestore.rules`.
