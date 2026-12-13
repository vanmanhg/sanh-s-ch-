# Kế Hoạch Phát Triển Giao Diện Giọng Nói Rảnh Tay (Zero-Touch Voice UI)

> **Mục tiêu:** Giúp nông dân đang làm vườn (tay ướt, dính đất, đeo găng tay, dưới trời nắng gắt) có thể **ra lệnh chăm sóc**, **tra cứu bệnh trên cây** và **nghe đọc hướng dẫn** hoàn toàn bằng giọng nói mà không cần nhìn hoặc chạm nhiều vào màn hình.  
> **Thành phần triển khai thực tế:** `src/components/HandsFreeVoiceAssistant.tsx` · `src/utils/voiceCommandEngine.ts` · `src/hooks/useHybridSpeechToText.ts` · `src/components/VoiceGuideSection.tsx`

---

## 1. Kiến Trúc Máy Trạng Thái Giọng Nói Rảnh Tay (Voice UI State Machine)

```text
[Idle / Nút nổi 56px]
   │  (Chạm 1 lần bằng mu bàn tay / khẩu lệnh mở)
   ▼
[Acoustic Cue: Web Audio Tone 660→880Hz] ──► [Listening (STT 2 Lớp)]
                                                    │
         ┌──────────────────────────────────────────┘
         ▼
[Intent Router + Dialect Normalizer (Client < 30ms)]
   ├──► Care Command (WATER_PLANT / FERTILIZE_PLANT / UPDATE_MOISTURE / CHECK_WATERING_DUE)
   │       └─ Cập nhật trực tiếp plants + IndexedDB localPlants + outbox (khi offline)
   ├──► Disease Lookup (LOOKUP_DISEASE)
   │       └─ Truy vấn Bách khoa bệnh hại ngoại tuyến (offlineCareGuides / DISEASE_ENCYCLOPEDIA)
   ├──► Care Guide Readout (READ_PLANT_GUIDE / TTS_CONTROL)
   │       └─ Tổng hợp lịch tưới, ánh sáng, nhiệt độ & đọc to theo tốc độ 0.8x / 1.0x / 1.2x
   └──► Navigation / Open Q&A (NAVIGATE / OFFLINE_QA)
           └─ Điều hướng tab hoặc trả lời tức thì từ tri thức nông học cục bộ
         │
         ▼
[TTS Readout (speechSynthesis)] ──(Hands-Free Loop BẬT)──► Tự đợi 450ms & quay lại Listening
```

---

## 2. Ba Luồng Nghiệp Vụ Không Chạm Màn Hình

### 2.1 Ra lệnh chăm sóc cây trong vườn
- **Khẩu lệnh hỗ trợ:**
  - *"Cây nào cần tưới hôm nay?"* → Tính toán trực tiếp từ `lastWatered + wateringFrequencyDays` và `soilMoisturePercent < 45%`, đọc to từng cây kèm vị trí và lượng nước.
  - *"Đã tưới cây cà chua"* / *"Ghi nhận tưới sầu riêng"* → Đánh dấu đã tưới, nâng độ ẩm mục tiêu, lưu lịch sử vào `localPlants` (IndexedDB) và xếp hàng `plantSync` nếu đang ngoại tuyến.
  - *"Đã bón phân cho hoa hồng"* → Ghi nhận `CareLog` loại `'fertilize'`.
  - *"Cập nhật độ ẩm cây lan 68%"* → Cập nhật biểu đồ độ ẩm 7 ngày gần nhất.

### 2.2 Tra cứu bệnh trên cây bằng giọng nói (Hoạt động cả khi Offline)
- **Chuẩn hóa phương ngữ trước khi khớp:** Tự động quy đổi từ ngữ vùng miền (`bông → hoa`, `trái → quả`, `xì mủ → nấm thối thân`, `chết ẻo → héo rũ lở cổ rễ`).
- **Khẩu lệnh hỗ trợ:** *"Tra cứu bệnh vàng lá gân xanh"*, *"Cây sầu riêng bị xì mủ thân"*, *"Trị rệp sáp thế nào?"*.
- **Đầu ra âm thanh ngắn gọn:** Đọc tên bệnh, cây chủ, 2 triệu chứng nhận biết và bước 1–2 phác đồ sinh học ưu tiên (Dầu Neem, Trichoderma) trong < 25 giây.

### 2.3 Nghe đọc hướng dẫn chăm sóc rảnh tay & Điều khiển phát lại
- **Khẩu lệnh đọc hướng dẫn:** *"Đọc hướng dẫn chăm sóc cây cà chua"*, *"Cách chăm cây trầu bà"*.
- **Khẩu lệnh điều khiển loa không chạm:**
  - *"Dừng đọc"* / *"Tắt loa"* → Dừng phát ngay và ngắt vòng lặp tự nghe.
  - *"Đọc lại"* → Phát lại câu hướng dẫn vừa rồi.
  - *"Đọc chậm hơn"* (`0.8x`) / *"Đọc nhanh hơn"* (`1.2x`) → Lưu tốc độ ưu tiên vào `localStorage`.

---

## 3. Tiêu Chuẩn Công Thái Học Ngoài Đồng (Field Ergonomics)

| Tiêu chí | Giải pháp thiết kế trong Nông Trợ Xanh AI |
| :--- | :--- |
| **Tay ướt / dính đất / đeo găng** | Chỉ cần chạm 1 lần nút Micro góc phải (`56×56px`) hoặc nút thu âm `80×80px`; chế độ **Tự nghe tiếp sau khi đọc** duy trì hội thoại đa bước không cần chạm lại. |
| **Không cần nhìn màn hình** | Phát âm báo bíp Web Audio API (`playVoiceChime`) phân biệt rõ lúc **Bắt đầu nghe** (`660→880Hz`), **Hoàn tất lệnh** (`523→784Hz`) và **Lỗi/Không rõ** (`360→240Hz`). |
| **Chói nắng ngoài trời** | Nền trắng/đen độ tương phản ≥ 4.5:1 (WCAG AA), loại bỏ chữ mờ và họa tiết rung nhấp nháy gây mỏi mắt. |
| **Mất sóng 3G/4G ngoài rẫy** | Toàn bộ 3 tác vụ chính (ghi tưới/bón, tra bách khoa bệnh, đọc hướng dẫn cây) xử lý 100% cục bộ không phụ thuộc Internet. |

---

## 4. Lộ Trình Triển Khai 4 Giai Đoạn

1. **Giai đoạn 1 · Cốt lõi rảnh tay (Đã hoàn thành):** Hook `useHybridSpeechToText` (Web Speech + Gemini Transcribe), `voiceCommandEngine.ts`, và lớp phủ `HandsFreeVoiceAssistant` tích hợp trên toàn ứng dụng.
2. **Giai đoạn 2 · Đồng bộ phương ngữ 5 ngôn ngữ:** Mở rộng mẫu câu chăm sóc & bệnh cây cho tiếng Khmer (`km-KH`), Hoa (`zh-CN`), Anh (`en-US`), Nhật (`ja-JP`).
3. **Giai đoạn 3 · Tự động đánh thức & Chống ồn gió WebRTC:** Áp dụng bộ lọc băng thông cao (high-pass 120Hz) trước khi gửi âm thanh để triệt tiếng gió đồng ruộng.
4. **Giai đoạn 4 · Tích hợp Gemini Live Streaming Audio:** Nâng cấp sang phiên bản hội thoại hai chiều độ trễ thấp khi mạng 4G/Wifi ổn định, giữ nguyên bộ định tuyến cục bộ làm lớp dự phòng ngoại tuyến.
