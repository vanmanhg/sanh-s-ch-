# Kịch Bản Chatbot Hỗ Trợ Nông Dân & Đề Xuất Tích Hợp Speech-to-Text (Nông Trợ Xanh AI)

> **Mục tiêu:** Cho phép nông dân ngoài vườn hoặc ngoài đồng rảnh tay hỏi đáp kỹ thuật, truy vấn độ ẩm – lịch tưới – thời tiết – giá nông sản và **đọc thành tiếng để tạo Nhật Ký Sinh Trưởng (`growthJournals`) tự động** mà không cần gõ phím.  
> **Kiến trúc liên quan:** `src/components/ChatbotView.tsx`, `src/components/GrowthJournalView.tsx`, `src/hooks/useHybridSpeechToText.ts`, `server.ts` (`/api/gemini/chat`, `/api/gemini/transcribe`, `/api/gemini/voice-journal-parse`), `src/utils/offlineChatKnowledge.ts`.

---

## 01. Bộ 6 Kịch Bản Chatbot Hỗ Trợ Nông Dân Theo Vòng Đời Canh Tác

### Kịch bản 1: Chẩn đoán sâu bệnh & chuẩn hóa phương ngữ ngoài vườn
- **Bối cảnh:** Nông dân đang đứng cạnh luống cây, tay dính đất/nước, nói bằng giọng địa phương (ví dụ: *"Cây sầu riêng nhà tui bông bị rụng quá trời, thân chỗ gốc thấy xì mủ nâu thì xịt gì cho an toàn?"*).
- **Luồng hội thoại chuẩn 5 bước:**
  1. **STT + Dialect Normalizer:** Chuyển giọng nói thành chữ, chuẩn hóa *bông → hoa*, *xì mủ → nấm Phytophthora*.
  2. **Tiêm ngữ cảnh vườn:** Đối chiếu với danh sách `plants` và thời tiết hiện tại (`weather.humidity`, mưa nhiều dễ bùng nấm).
  3. **Phản hồi có cấu trúc dễ nghe (Voice-Friendly < 25 giây):**
     - Kết luận nguyên nhân cốt lõi (nấm *Phytophthora* + ẩm độ cao).
     - Hướng dẫn kiểm tra thực tế (cạo nhẹ vỏ chỗ vết chảy nhựa xem có thâm nâu không).
     - Phác đồ hữu cơ ưu tiên (cạo sạch vết bệnh, quét gốc *Trichoderma* / dung dịch đồng sinh học + tỷ lệ pha cụ thể).
     - Cảnh báo an toàn thời gian cách ly (PHI) nếu phải dùng thuốc BVTV.
  4. **Hành động tiếp theo (CTA):** Gợi ý mở **Chẩn Đoán Ảnh AI** nếu cần soi vết bệnh chính xác hơn.

### Kịch bản 2: Nhập Nhật Ký Cây Trồng Bằng Giọng Nói (Voice-to-Journal Slot Filling)
- **Bối cảnh:** Sau khi thăm vườn hoặc quét mã QR trên chậu/cây, người dùng bấm **Nhập Bằng Giọng Nói** và đọc tự nhiên:
  > *"Hôm nay cây cà chua Cherry ngoài ban công cao khoảng 65 phân, đếm được 24 lá, đất còn ẩm khoảng 68 phần trăm, cây đang ra nụ khỏe mạnh, sáng nay mới bón thêm phân trùn quế."*
- **Luồng xử lý Slot-Filling (`POST /api/gemini/voice-journal-parse`):**
  - Trích xuất JSON chuẩn khớp schema `GrowthJournalEntry`:
    ```json
    {
      "matchedPlantId": "plant-tomato-1",
      "vitalityStatus": "flowering",
      "heightCm": 65,
      "leafCount": 24,
      "soilMoisturePercent": 68,
      "tags": ["Đang ra nụ", "Đất đủ ẩm", "Bón hữu cơ"],
      "notes": "Cây cà chua Cherry phát triển tốt, sáng nay đã bón bổ sung phân trùn quế.",
      "observations": "Chiều cao đạt 65 cm, 24 lá khỏe, đất ẩm 68%."
    }
    ```
  - Tự động điền toàn bộ trường trên biểu mẫu **Nhật Ký Sinh Trưởng** để nông dân chỉ cần kiểm tra nhanh và bấm **Lưu Nhật Ký**.

### Kịch bản 3: Truy vấn nhanh lịch tưới nước, độ ẩm đất & chăm sóc trong ngày
- **Bối cảnh:** Buổi sáng trước khi ra vườn, nông dân hỏi nhanh qua micro: *"Hôm nay những cây nào trong vườn đang thiếu nước cần tưới trước?"*
- **Luồng xử lý:** Chatbot đọc dữ liệu `gardenContext.plants` (`soilMoisturePercent`, `wateringFrequencyDays`) từ `AppContext`, lọc các cây có độ ẩm < 45% hoặc đến hạn tưới, trả lời tên cây kèm lượng nước khuyến nghị và tự động đọc thành tiếng khi bật **Chế độ rảnh tay**.

### Kịch bản 4: Hỏi đáp thời tiết nông vụ & phòng tránh thời tiết cực đoan
- **Bối cảnh:** Trời chuyển mây dông hoặc nắng nóng kéo dài, người dùng hỏi: *"Chiều nay khu vườn nhà mình có mưa dông hay nắng gắt trên 36 độ không, cần che lưới lan không?"*
- **Luồng xử lý:** Kết hợp dữ liệu `weather` thực tế và ngưỡng `WeatherPreference`, chatbot cảnh báo nguy cơ sốc nhiệt / úng rễ và đề xuất lịch tưới bù hoặc căng lưới giảm nắng 50%.

### Kịch bản 5: Tra cứu giá nông sản & hỗ trợ kết nối mua bán trực tiếp
- **Bối cảnh:** Nông dân chuẩn bị thu hoạch, hỏi: *"Giá sầu riêng Ri6 hoặc cà chua bi hôm nay ra sao, và làm sao đăng bán trực tiếp cho thương lái trên app?"*
- **Luồng xử lý:** Tóm tắt xu hướng giá tham khảo, nhắc kiểm tra tiêu chuẩn VietGAP/cách ly an toàn và hướng dẫn mở **Diễn Đàn Giao Thương** để đăng tin kèm liên kết Zalo/Facebook/Telegram.

### Kịch bản 6: Điều hướng ứng dụng hoàn toàn rảnh tay (Voice Command Router)
- **Bối cảnh:** Khi đang làm vườn, nông dân nói khẩu lệnh ngắn: *"Mở nhật ký cây trồng"*, *"Quét mã QR cây"*, *"Mở bản đồ vật tư nông nghiệp"*, *"Xem thời tiết tuần này"*.
- **Luồng xử lý:** Bộ `detectVoiceNavigationIntent()` nhận diện ngay ở client (< 50 ms) không tốn token AI và chuyển thẳng sang màn hình tương ứng.

### Bảng Xử Lý Ngoại Lệ Hội Thoại (Fallback & Recovery)
| Tình huống ngoại lệ | Nguyên nhân | Cách xử lý của hệ thống |
| --- | --- | --- |
| **Ghi âm bị ồn gió / quá ngắn** | Môi trường ngoài ruộng gió to hoặc người dùng chưa kịp nói | Chuyển sang chế độ `gemini-3.5-transcribe` lọc nhiễu hoặc thông báo rõ bằng giọng nói/banner nhẹ: *"Tôi nghe chưa rõ, bà con vui lòng giữ nút Micro và nói lại chậm hơn nhé."* |
| **Câu hỏi thiếu tên cây / mơ hồ** | Ví dụ: *"Lá bị vàng phải làm sao?"* | Đối chiếu cây có `healthScore` thấp nhất trong vườn, trả lời hướng dẫn kiểm tra sơ bộ + hỏi 1 câu làm rõ duy nhất. |
| **Mất sóng 3G/4G ngoài rẫy** | `isOffline === true` hoặc timeout API | Tự động chuyển sang `findOfflineAgriculturalAnswer()` (`src/utils/offlineChatKnowledge.ts`) cho chatbot và `parseVoiceToJournalLocally()` cho nhập nhật ký bằng giọng nói. |

---

## 02. Đề Xuất Phương Án Tích Hợp Speech-to-Text (STT)

### 2.1 So sánh 3 phương án kiến trúc STT

| Tiêu chí | Phương án A: Chỉ Web Speech API | Phương án B: Chỉ Server STT (`gemini-3.5-transcribe`) | Phương án C: **Hybrid STT 2 Lớp (Đề xuất)** |
| --- | --- | --- | --- |
| **Độ trễ nhận chữ tạm thời** | Rất nhanh (< 300 ms, streaming chữ ngay khi nói) | Chậm hơn (1.2 – 2.5 giây sau khi dừng nói) | **< 300 ms** khi dùng Lớp 1, **1.5 giây** khi fallback Lớp 2 |
| **Hỗ trợ thiết bị & trình duyệt** | Tốt trên Chrome Android; **hạn chế trên Safari iOS, Firefox** | Mọi trình duyệt có `MediaRecorder` (iOS, Android, Desktop) | **100% thiết bị** nhờ tự động fallback |
| **Tiếng Khmer (`km-KH`) & phương ngữ vùng miền** | Hay nhận sai từ nông nghiệp (xì mủ, bọ trĩ, Trichoderma) | Chính xác vượt trội nhờ prompt từ vựng nông học | **Rất cao** (cho phép chuyển chế độ *Chống ồn / Phương ngữ*) |
| **Chi phí API & Offline** | Miễn phí trên trình duyệt hỗ trợ | Tốn quota API mỗi lượt ghi âm | **Tiết kiệm 80%+ chi phí** vì ưu tiên Lớp 1 khi phù hợp |

### 2.2 Kiến trúc Pipeline Hybrid Speech-to-Text Đã Tích Hợp

```text
[Người dùng bấm Micro trong ChatbotView hoặc GrowthJournalView]
        |
        +--> Kiểm tra quyền Micro & chế độ STT:
        |
        +--> LỚP 1: Web Speech API (Chrome / Edge / Android chuẩn)
        |      - interimResults = true (hiện chữ tức thì khi đang nói)
        |      - lang = vi-VN | en-US | zh-CN | km-KH | ja-JP
        |      - Nếu lỗi (not-supported / network / chọn Chống ồn) ---> Fallback Lớp 2
        |
        +--> LỚP 2: MediaRecorder + Gemini 3.5 Transcribe (iOS / Khmer / Ồn gió)
        |      - AudioConstraints: echoCancellation, noiseSuppression, autoGainControl = true
        |      - Gửi base64 audio -> POST /api/gemini/transcribe (server.ts)
        |      - Model: 'gemini-3.5-transcribe' + từ điển nông học Việt Nam
        |
        v
[Transcript Văn Bản Chuẩn Hóa]
        |
        +---> Nếu đang ở GrowthJournalView:
        |       Gọi POST /api/gemini/voice-journal-parse (model: 'gemini-4-hydrogen' + Type Schema)
        |       (Fallback offline: parseVoiceToJournalLocally)
        |       -> Tự động điền Plant, Height, Leaves, Moisture, Vitality, Tags, Notes
        |
        +---> Nếu đang ở ChatbotView:
                1. Kiểm tra Intent Điều Hướng (detectVoiceNavigationIntent) -> Chuyển tab ngay
                2. Nếu là câu hỏi -> Gửi kèm gardenContext tới POST /api/gemini/chat
                3. Nếu bật Rảnh tay -> Đọc phản hồi qua speechSynthesis
```

### 2.3 Quy Chuẩn Bảo Mật, Quyền Riêng Tư & Trải Nghiệm Ngoài Vườn
1. **Không lưu trữ tệp âm thanh thô:** Dữ liệu ghi âm (`audio/webm` / `audio/mp4`) chỉ tồn tại tạm thời trên RAM trong lúc truyền tới `/api/gemini/transcribe`, không ghi xuống database hay ổ đĩa máy chủ.
2. **Quản lý quyền trình duyệt (`Permissions-Policy`):** Đã bật `microphone=(self)` trong `src/lib/serverSecurity.ts`, không dùng `window.alert` khi từ chối quyền, luôn hiển thị thông báo hướng dẫn ngay trong giao diện.
3. **Nút bấm thao tác rảnh tay lớn ($\ge 44 \times 44\text{ px}$):** Dễ chạm khi nông dân đang đeo găng tay hoặc cầm điện thoại một tay ngoài đồng.
