# Kiến Trúc Kỹ Thuật Offline-First Cho Ứng Dụng Nông Nghiệp (Nông Trợ Xanh AI)

> **Phiên bản tài liệu:** 2.0 (Cập nhật kiến trúc đồng bộ 6 Store IndexedDB & AI Thị giác lai)  
> **Phạm vi hệ thống:** PWA (`vite-plugin-pwa` + Workbox `src/sw.ts`), IndexedDB (`nongtro-offline-sync-v1` v3), Firebase Firestore (`ai-studio-nngtrxanhaitrllm-a32bc191-8d9b-4489-88f3-816df283d580`), Backend Express + Cloud SQL PostgreSQL (`server.ts`), React 19 + Vite 8.  
> **Tài liệu liên quan:** `docs/LOCAL_DATA_AND_SYNC_SCHEMA.md` (Lược đồ 6 Store & Causal Outbox) · `docs/AI_VISION_TRAINING_PIPELINE.md` (Quy trình AI Nhận diện & Chẩn đoán) · `docs/VOICE_UI_DEVELOPMENT_PLAN.md` (Giao diện Giọng nói Rảnh tay).  
> **Mục tiêu cốt lõi:** Giúp nông dân thao tác mượt mà ngoài đồng ruộng/vườn rẫy (nơi sóng 2G/3G chập chờn hoặc mất mạng hoàn toàn) trên điện thoại Android cấu hình thấp (RAM 2–3 GB), dữ liệu cây trồng, nhật ký và hướng dẫn chăm sóc không bao giờ bị mất và tự động đồng bộ an toàn khi có mạng trở lại.

---

## 1. Phân Tích Hiện Trạng & Khoảng Trống Kỹ Thuật

Qua rà soát mã nguồn hiện tại của **Nông Trợ Xanh AI**:

1. **Đã có nền tảng PWA & bộ đệm cơ bản:**
   - `vite.config.ts` cấu hình `VitePWA` (`strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'`) để precache toàn bộ shell tĩnh (`*.js, *.css, *.html, *.svg, *.png`).
   - `src/sw.ts` thiết lập Workbox `NavigationRoute` (`/index.html`), `CacheFirst` cho ảnh & Google Fonts, `NetworkFirst` (timeout 5s) cho `/api/care-plans`, `/api/care-tasks`, `/api/weather`, và `IndexedDB` (`nongtro-workbox-push-db`) lưu lịch tưới & ngưỡng cảnh báo thời tiết.
   - `src/utils/offlineCache.ts` lưu bách khoa bệnh hại (`DISEASE_ENCYCLOPEDIA`), hướng dẫn (`VIDEO_GUIDES`), trạm vật tư (`AGRI_STATIONS`) và công cụ `matchOfflineSymptoms()` chạy offline hoàn toàn.
2. **Các điểm nghẽn cần nâng cấp để đạt chuẩn Offline-First thực thụ:**
   - **Firestore chưa bật bộ đệm bền vững đa tab:** `src/lib/firebase.ts` đang dùng `getFirestore(app, FIRESTORE_DATABASE_ID)` mặc định (chỉ cache trên RAM, mất khi tải lại trang offline). Cần nâng cấp lên `initializeFirestore(..., { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`.
   - **`localStorage` quá tải & chặn luồng chính:** `src/utils/offlineCache.ts` tuần tự hóa JSON đồng bộ vào `localStorage` (giới hạn ~5 MB, dễ lỗi `QuotaExceededError` nếu chứa nhật ký sinh trưởng có ảnh `photoDataUrl` tối đa 220 KB hoặc ảnh chẩn đoán `thumbnailDataUrl` 150 KB).
   - **Chưa có hàng đợi Outbox hợp nhất cho Cloud SQL & REST API:** Khi mất mạng, các thao tác `/api/care-plans`, `/api/care-tasks/:id/complete`, ghi nhật ký `growthJournals` có ảnh đính kèm, hoặc gửi bài diễn đàn `forumPosts` cần xếp hàng trong `IndexedDB` kèm khóa chống trùng lặp (`clientMutationId`).
   - **Bundle khởi đầu nặng cho máy cấu hình thấp:** `src/App.tsx` đang import tĩnh toàn bộ hơn 20 màn hình, kéo theo `recharts`, `three`, `@vis.gl/react-google-maps`, `d3`, `jspdf`, `jsqr` ngay lần mở app đầu tiên.

---

## 2. Kiến Trúc Tổng Thể 4 Tầng (4-Layer Offline-First Architecture)

```text
+-------------------------------------------------------------------------+
| TẦNG 1: PRESENTATION & LITE UI LAYER (React 19 + Tailwind v4)          |
|  - Route Code-Splitting (React.lazy) cho MyGarden, Map, AR, Finance     |
|  - Optimistic UI (cập nhật tức thì < 50ms), Lite Mode cho máy yếu       |
|  - Offline Indicator Bar & Trạng thái hàng đợi (Đang chờ đồng bộ: N)    |
+------------------------------------+------------------------------------+
                                     | Local-First Read / Optimistic Write
+------------------------------------v------------------------------------+
| TẦNG 2: APPLICATION OUTBOX & STATE ENGINE (AppContext + SyncManager)    |
|  - Mọi thao tác ghi đi qua Outbox trước (Write-Local-First)             |
|  - Gán clientMutationId (UUID v4) + causalSeq + deviceUpdatedAt         |
|  - Trình lắng nghe: online, visibilitychange, SW Background Sync        |
+------------------------------------+------------------------------------+
                                     | Async Transactions & Cache Routing
+------------------------------------v------------------------------------+
| TẦNG 3: MULTI-TIER LOCAL PERSISTENCE (Lưu Trữ Cục Bộ 4 Ngăn)            |
|  [3A] IndexedDB (nongtro-db-v1): Dữ liệu cấu trúc + Outbox + Media Blob |
|  [3B] Firestore Persistent Cache: Snapshot & pending writes cho Cloud   |
|  [3C] CacheStorage (Workbox): App Shell, Fonts, Map SVG, Thumbnails     |
|  [3D] localStorage (<100KB): Chỉ giữ theme, language, liteMode flag     |
+------------------------------------+------------------------------------+
                                     | Batched Delta Sync / Backoff Retry
+------------------------------------v------------------------------------+
| TẦNG 4: CLOUD & HYBRID BACKENDS (Chỉ đồng bộ phần thay đổi)             |
|  - Firebase Firestore (ai-studio-nngtrxanhaitrllm-a32bc191-8d9b-4489-88f3-816df283d580)
|    Collections: users, diagnoses, growthJournals, weatherPreferences,   |
|                 forumPosts, tradeInquiries, socialProfiles              |
|  - Express + Cloud SQL PostgreSQL (server.ts):                          |
|    /api/care-plans, /api/care-tasks, /api/weather/*, /api/gemini/*      |
+-------------------------------------------------------------------------+
```

---

## 3. Giải Pháp Lưu Trữ Dữ Liệu Cục Bộ (Local Data Storage Strategy)

### 3.1 Phân tầng lưu trữ theo đặc tính dữ liệu

| Tầng lưu trữ | Dung lượng khả dụng | Loại dữ liệu lưu trữ | Cơ chế đọc/ghi & Lưu ý |
| :--- | :--- | :--- | :--- |
| **IndexedDB (`nongtro-db-v1`)** | 50 MB – >1 GB (tùy bộ nhớ máy) | `plants`, `growthJournals`, `carePlans`, `careTasks`, `offlineKnowledge`, `mediaBlobs`, `syncOutbox` | Bất đồng bộ, không chặn UI thread, hỗ trợ index theo `plantId`, `entryDate`, `status`. |
| **Firestore `persistentLocalCache`** | ~40 MB mặc định (có thể cấu hình `cacheSizeBytes`) | Mirror trực tiếp các collection `diagnoses`, `growthJournals`, `weatherPreferences`, `users`, `forumPosts` | Dùng `persistentMultipleTabManager()` để nhiều tab/PWA mở cùng lúc không khóa DB. |
| **CacheStorage (Workbox `src/sw.ts`)** | Theo quota Origin (~6% dung lượng trống) | JS/CSS bundle (`precacheAndRoute`), Google Fonts, `/cached-agri-map.svg`, ảnh cây (`CacheFirst`), `/api/weather` (`NetworkFirst`) | Giảm 100% lưu lượng mạng 2G/3G khi mở lại app ngoài vườn. |
| **`localStorage`** | Giới hạn cứng ~5 MB (chỉ dùng `< 100 KB`) | `theme`, `language`, `liteModeEnabled`, `activeTab`, khóa phiên tối giản | **Di dời** `nongtro_cache_diseases`, `nongtro_cache_videos`, `nongtro_cache_stations` khỏi `localStorage` sang IndexedDB. |

### 3.2 Thiết kế Schema IndexedDB (`nongtro-db-v1`)

1. **`syncOutbox`** (`keyPath: 'clientMutationId'`, indexes: `by_status_createdAt`, `by_entity`):
   - `clientMutationId`: string (UUID v4, dùng làm Idempotency Key)
   - `targetBackend`: `'firestore' | 'rest_api'`
   - `entity`: `'plant' | 'growthJournal' | 'careTask' | 'carePlan' | 'diagnosis' | 'forumPost'`
   - `operation`: `'CREATE' | 'UPDATE' | 'DELETE' | 'COMPLETE_TASK'`
   - `payload`: object (dữ liệu delta; nếu có ảnh thì lưu `blobId` tham chiếu sang `mediaBlobs` để tránh phình JSON)
   - `status`: `'pending' | 'syncing' | 'failed' | 'conflict_review'`
   - `retryCount`: number, `nextRetryAt`: number (epoch ms), `baseServerUpdatedAt`: string | null
2. **`mediaBlobs`** (`keyPath: 'blobId'`, index: `by_createdAt`):
   - Lưu nhị phân `Blob` (WebP/JPEG đã nén từ client) của ảnh chụp lá bệnh hoặc ảnh nhật ký sinh trưởng. Chỉ chuyển thành JPEG Data URL `<= 145 KB` (đáp ứng `thumbnailDataUrl.maxLength = 150000` của `DiseaseDiagnosis` và `<= 210 KB` cho `GrowthJournalEntry.photoDataUrl` trong `firebase-blueprint.json`) ngay tại thời điểm đồng bộ lên Firestore.
3. **`offlineKnowledge`** (`keyPath: 'category'`):
   - Lưu `diseases`, `videos`, `stations`, `offlineChatRules` phục vụ `matchOfflineSymptoms()` và fallback chatbot khi mất mạng.

### 3.3 Nâng cấp Firebase Firestore Persistent Cache (`src/lib/firebase.ts`)

Thay vì gọi `getFirestore(app, FIRESTORE_DATABASE_ID)`, cấu hình cache bền vững đa tab giúp truy vấn cục bộ tức thì và xếp hàng ghi tự động của SDK Firebase ngay cả khi đóng mở trình duyệt:

```typescript
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  CACHE_SIZE_UNLIMITED,
} from 'firebase/firestore';

export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
      cacheSizeBytes: 50 * 1024 * 1024, // Giới hạn 50 MB an toàn cho máy RAM 2-3 GB
    }),
  },
  FIRESTORE_DATABASE_ID
);
```

---

## 4. Cơ Chế Đồng Bộ Hóa Dữ Liệu Khi Có Mạng (Sync Engine & Conflict Resolution)

### 4.1 Luồng Outbox Pattern & Chống Trùng Lặp (Idempotency)

1. **Bước 1 — Ghi cục bộ tức thì:** Người nông dân bấm *"Đã tưới cây"*, thêm bản ghi `GrowthJournalEntry`, hoặc tạo `DiseaseDiagnosis` ngoài vườn → App ghi ngay vào IndexedDB (`plants`/`growthJournals`) + đẩy bản ghi vào `syncOutbox` (`status: 'pending'`), cập nhật React State ngay lập tức (Optimistic UI).
2. **Bước 2 — Kích hoạt bộ lập lịch đồng bộ (`SyncTrigger`):**
   - Sự kiện `window.addEventListener('online')`
   - Sự kiện `document.addEventListener('visibilitychange')` khi chuyển từ nền lên foreground
   - Web Background Sync API trong `src/sw.ts` (`sync` tag `'nongtro-outbox-sync'`) tự chạy ngay khi Android có lại sóng di động dù người dùng đã đóng tab.
3. **Bước 3 — Xử lý tuần tự theo quan hệ nhân quả (Causal Ordering):**
   - Hàng đợi drain theo thứ tự FIFO ưu tiên: `carePlan` / `plant` (cha) → `careTask` / `growthJournal` / `diagnosis` (con) → `forumPost` → `mediaBlobs` (ảnh).
   - Mỗi request gửi kèm `X-Idempotency-Key: clientMutationId` (REST API) hoặc dùng `clientMutationId` làm `docId` xác định trước (`doc(db, 'growthJournals', clientMutationId)`) để tránh tạo bản ghi trùng lặp nếu mạng bị rớt đúng lúc server đang phản hồi.
4. **Bước 4 — Retry thông minh (Exponential Backoff + Full Jitter):**
   - Công thức: `delay = min(300_000, 1000 * 2^retryCount) * random(0.5, 1.0)` (tối đa 5 phút/lần thử, tối đa 8 lần trước khi chuyển sang chờ bấm đồng bộ thủ công).
   - Lỗi `4xx` nghiệp vụ hoặc vi phạm Security Rules (ví dụ sửa `diagnosis` đã `resolved`) **không retry mù quáng**, đánh dấu `conflict_review` để hiển thị cho người dùng.

### 4.2 Chiến Lược Giải Quyết Xung Đột (Conflict Resolution Matrix)

| Thực thể / Dữ liệu | Bản chất nghiệp vụ | Chiến lược giải quyết xung đột |
| :--- | :--- | :--- |
| **`growthJournals` (Nhật ký sinh trưởng)** | Nhật ký quan sát theo ngày (`entryDate`) | **Append-Only + Immutable Log:** Mỗi lần tạo dùng UUID riêng → hầu như không xung đột. Nếu sửa cùng 1 `entryId` trên 2 máy, hợp nhất trường `notes` theo dấu thời gian hoặc chọn bản ghi mới hơn theo `updatedAt`. |
| **`careTasks` (Đánh dấu đã tưới/bón phân)** | Trạng thái hoàn thành công việc | **Idempotent State Transition:** Nếu client A và B đều đánh dấu hoàn thành cùng một `taskId`, server chấp nhận trạng thái `completed` một lần duy nhất (HTTP 200 idempotent). |
| **`diagnoses` (Chẩn đoán bệnh cây)** | Có trạng thái kết thúc **`status: 'resolved'`** trong Firestore Rules | **Terminal-State Guard + Server-Win:** Nếu hồ sơ trên Firestore đã chuyển sang `'resolved'`, mọi cập nhật offline cũ hơn sẽ bị từ chối ở client và đánh dấu đồng bộ xong theo trạng thái server để tuân thủ Security Rules. |
| **`weatherPreferences` & `userProfile`** | Cấu hình ngưỡng cảnh báo, ngôn ngữ, theme | **Last-Write-Wins (LWW) theo Field-Level Merge:** Chỉ gửi các trường thay đổi (`merge: true`) kèm `serverTimestamp()`. |
| **`mediaBlobs` (Ảnh chụp lá bệnh)** | Dung lượng lớn trên mạng 2G/3G | **Deferred Thumbnail-First Upload:** Khi mạng yếu (`navigator.connection.effectiveType` là `2g`/`slow-2g`), chỉ đồng bộ JSON + thumbnail WebP/JPEG nén `< 80 KB`; hoãn ảnh độ phân giải cao đến khi có Wi-Fi/4G. |

---

## 5. Tối Ưu Hóa Giao Diện & Hiệu Năng Cho Thiết Bị Cấu Hình Thấp

Nhắm tới điện thoại Android giá rẻ (2–3 GB RAM, chip 4 nhân cấp thấp, màn hình HD 360px, nắng gắt ngoài đồng, mạng 2G/3G):

### 5.1 Tối ưu kích thước tải & bộ nhớ (Bundle & Memory Budget)
1. **Route-Level Code Splitting (`React.lazy` + `Suspense`):**
   - Tách ngay các màn hình nặng khỏi bundle chính trong `src/App.tsx`:
     - `MyGardenView` (kèm `recharts`)
     - `ARGardenOverlayView` (kèm `three`)
     - `AgriMapView` (kèm `@vis.gl/react-google-maps`)
     - `FinancePriceView` (kèm `d3`)
     - `GrowthJournalView` (kèm `jsqr`, `qrcode`, `jspdf`)
   - Mục tiêu bundle khởi động (Initial JS + CSS gzipped): **< 150 KB**; chỉ tải module khi người dùng bấm vào tab tương ứng và Workbox sẽ tự cache cho lần sau.
2. **Nén ảnh trước khi lưu & hiển thị:**
   - Dùng `createImageBitmap()` (giải mã ảnh ngoài luồng chính nếu trình duyệt hỗ trợ) thay vì giữ ảnh gốc 4–12 MP trên RAM (tránh lỗi crash tab Out-Of-Memory trên iOS/Android 2GB RAM).
   - Giới hạn chiều rộng tối đa **720px**, chất lượng JPEG/WebP **0.65**, kích thước < 145 KB để khớp hoàn toàn giới hạn `firebase-blueprint.json`.
3. **Danh sách dài & Virtualization:**
   - Giới hạn DOM hiển thị ban đầu **20 mục/trang** (Infinite Window hoặc Virtual List cho Nhật ký, Diễn đàn, Bách khoa bệnh) để số lượng DOM nodes luôn **< 800 nodes**.

### 5.2 Chế độ Giao Diện Nhẹ (Lite Mode) & Tiết Kiệm Pin Ngoài Ruộng
1. **Loại bỏ hiệu ứng GPU đắt đỏ trên máy yếu:**
   - Tắt `backdrop-blur-*`, bóng đổ đa tầng (`shadow-2xl`), và các animation lặp vô hạn (`animate-pulse`, `animate-bounce`, particle WebGL) khi bật **Chế Độ Nhẹ (Lite Mode)** hoặc khi phát hiện `navigator.deviceMemory <= 3` / `prefers-reduced-motion: reduce`.
2. **Nhận diện mạng chậm (`Network Information API`):**
   - Kiểm tra `navigator.connection?.saveData` hoặc `effectiveType === '2g' | 'slow-2g'`:
     - Tự động không tải trước ảnh bài viết diễn đàn (`loading="lazy"` + placeholder màu đặc).
     - Chuyển biểu đồ lịch sử độ ẩm sang bảng số súc tích nếu cần giảm tải JS.
3. **Khả năng đọc ngoài trời nắng & thao tác bằng một tay:**
   - Độ tương phản chữ/nền tối thiểu **4.5:1** (`zinc-900` trên nền `white`/`emerald-50`).
   - Kích thước nút bấm cảm ứng tối thiểu **44 × 44 px** (dễ bấm khi tay dính đất hoặc đeo găng tay làm vườn).
   - Số liệu dùng `tabular-nums` để không giật layout khi cập nhật phần trăm độ ẩm hoặc tiến độ đồng bộ.

---

## 6. Lộ Trình Nâng Cấp Khả Thi Cho Nông Trợ Xanh AI

1. **Giai đoạn 1 (Tuần 1 — Rủi ro thấp, hiệu quả ngay):**
   - Bật `persistentLocalCache` + `persistentMultipleTabManager` trong `src/lib/firebase.ts`.
   - Chuyển `src/App.tsx` sang `React.lazy` cho 6 module nặng (`recharts`, `three`, `d3`, `maps`, `jsqr`/`jspdf`).
   - Tắt `animate-pulse` trên banner để giảm tiêu thụ CPU nền.
2. **Giai đoạn 2 (Tuần 2 — Lõi Offline Persistence):**
   - Tạo `src/utils/indexedDbStore.ts` (`nongtro-db-v1`) thay thế lưu trữ mảng lớn trong `localStorage` của `src/utils/offlineCache.ts`.
   - Di dời `DISEASE_ENCYCLOPEDIA`, `VIDEO_GUIDES`, `AGRI_STATIONS` sang IndexedDB kèm migration tự động 1 lần.
3. **Giai đoạn 3 (Tuần 3 — Outbox Sync Engine & Lite Mode):**
   - Triển khai `SyncOutboxManager` gắn với `src/sw.ts` (`sync` event `'nongtro-outbox-sync'`) + chỉ báo hàng đợi ở Header.
   - Bổ sung công tắc **Chế độ Tiết Kiệm Dữ Liệu / Máy Cấu Hình Thấp (Lite Mode)** trong khu vực Tài Khoản & Cài Đặt.

---

## 7. Kiến Trúc Hoạt Động Ngoại Tuyến & Tự Động Đồng Bộ Cho 3 Tính Năng Cốt Lõi (Đã Triển Khai)

### 7.1 Nhật Ký Cây Trồng Ngoại Tuyến (`GrowthJournalView.tsx` + `src/lib/firebase.ts` + `src/utils/offlineOutbox.ts`)
- **Bộ đệm Cloud SDK đa tab:** `src/lib/firebase.ts` sử dụng `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: 50 * 1024 * 1024 }) }, FIRESTORE_DATABASE_ID)` để đọc lại nhật ký và dữ liệu vườn ngay lập tức kể cả khi tải lại trang trong lúc mất mạng.
- **Kho lưu trữ & Outbox IndexedDB (`nongtro-offline-sync-v1`):**
  - Store `localJournals`: Lưu ngay lập tức bản ghi nhật ký mới kèm ảnh nén (`photoDataUrl <= 220 KB`), chỉ số chiều cao, số lá, độ ẩm đất và ghi chú giọng nói/văn bản khi ngoại tuyến hoặc mất kết nối giữa chừng.
  - Store `outbox`: Gắn khóa chống trùng lặp `clientMutationId` theo thứ tự FIFO nhân quả (`growthJournal`), hiển thị trạng thái *"Chờ đồng bộ đám mây"* trực tiếp trên thẻ nhật ký.
  - Đồng thời cập nhật Optimistic UI vào `MyGardenView` (`addGrowthEntry`) để biểu đồ phát triển & độ ẩm vẫn liên tục.

### 7.2 Nhận Diện Ảnh Cơ Bản Ngoại Tuyến & Tinh Chỉnh AI Đám Mây (`PlantIdentifyView.tsx`)
- **Pipeline Sàng Lọc Quang Phổ Cục Bộ (0-Network Canvas Screening):**
  1. Thu nhỏ ảnh chụp lá/cây về ma trận **64 × 64 pixels** trên Canvas nội bộ (`measurePhotoChromaticMetrics` trong `src/utils/offlineOutbox.ts`).
  2. Chuyển đổi từng điểm ảnh từ RGB sang HSL để đo 4 chỉ số nông học cơ bản:
     - **Diệp lục xanh (`chlorophyllGreenPct`)**: Dải `Hue 72°–165°` (`S >= 16%`, `g >= r`).
     - **Vàng lá / Chlorosis (`chlorosisYellowPct`)**: Dải `Hue 38°–71°` (cảnh báo thiếu đạm hoặc Vàng lá gân xanh).
     - **Đốm nâu / Hoại tử (`necroticBrownPct`)**: Dải `Hue 8°–38°` hoặc mô sẫm màu (cảnh báo nấm Thán thư / Đốm lá).
     - **Vùng bạc phấn (`palePatchPct`)**: `S < 17%`, `L >= 72%` (cảnh báo Rệp sáp dính trắng / Phấn trắng).
  3. Khớp kết quả với Bách khoa bệnh ngoại tuyến (`DISEASE_ENCYCLOPEDIA` trong `src/data/mockData.ts`) và gợi ý loài từ từ khóa nông dân (`userHint`), xuất phác đồ sinh học/phòng ngừa ngay lập tức mà không cần Internet.
- **Hàng đợi tinh chỉnh AI đám mây (`offlineScans` + `plantScan` Outbox):**
  - Ảnh đã chụp được nén ở mức `<= 220 KB` và lưu vào IndexedDB (`offlineScans`, trạng thái `queued_for_ai`).
  - Ngay khi có mạng, bộ đồng bộ tự động gửi ảnh tới `/api/gemini/plant-vision` để nâng cấp thành kết quả nhận diện loài & bệnh hại chuyên sâu của Gemini Vision và cập nhật trạng thái `refined_by_ai`.

### 7.3 Cơ Chế Tự Động Đồng Bộ Lên Đám Mây (`AppContext.tsx` + `Header.tsx`)
- **Trình lắng nghe đa sự kiện (`Auto-Sync Trigger`):** Tự động chạy `syncOfflineOutbox()` với mutex chống chạy trùng (`syncInFlight`) khi:
  - Trình duyệt phát sự kiện `window.addEventListener('online')`
  - Người dùng tắt chế độ Mô phỏng Offline (`isSimulatedOffline: false`)
  - Tab chuyển sang trạng thái hiển thị (`document.visibilityState === 'visible'`) hoặc nhận focus (`window` `'focus'`)
  - Người dùng hoàn tất đăng nhập Firebase Auth trong khi đang trực tuyến
- **Chỉ báo trực quan & Đồng bộ 1 chạm:** `Header.tsx` và `GrowthJournalView.tsx` hiển thị chính xác số lượng mục đang chờ trong Outbox (`pendingSyncCount`), thông báo `inAppToast` khi hoàn tất đồng bộ tự động và nút đồng bộ thủ công khi cần.

