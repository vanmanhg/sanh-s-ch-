# Tài Liệu Hướng Dẫn Tích Hợp Giọng Nói Đa Ngôn Ngữ & Tối Ưu Hóa Chatbot Chăm Sóc Cây Trồng

> **Phạm vi áp dụng:** Hệ thống **Nông Trợ Xanh AI** (`src/components/ChatbotView.tsx`, `src/context/AppContext.tsx`, `src/utils/offlineChatKnowledge.ts`, `src/lib/serverSecurity.ts`, `server.ts`).  
> **Mục tiêu:** Cho phép người trồng trọt điều khiển ứng dụng và đặt câu hỏi hoàn toàn rảnh tay (hands-free) bằng nhiều ngôn ngữ địa phương và phương ngữ vùng miền, đồng thời tối ưu hóa chatbot Gemini để trả lời chính xác theo dữ liệu thực tế của vườn.

---

## 01. Kiến Trúc Tích Hợp Điều Khiển & Nhập Liệu Bằng Giọng Nói

### 1.1 Mô hình Hybrid Speech-to-Text (STT) 2 Lớp
Do Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) hoạt động tốt trên Chrome/Edge Android nhưng bị hạn chế trên Safari iOS, Firefox, WebView nhúng hoặc khi gặp tiếng Khmer (`km-KH`) và tạp âm ngoài vườn, ứng dụng nên kết hợp **2 lớp nhận diện giọng nói**:

1. **Lớp 1 — Client Web Speech API (Độ trễ cực thấp < 300ms):**
   - Dùng cho thiết bị hỗ trợ `window.SpeechRecognition || window.webkitSpeechRecognition`.
   - Cấu hình `recognition.continuous = false`, `recognition.interimResults = true` để hiển thị chữ tạm thời ngay khi người dùng đang nói.
   - Tự động ánh xạ `language` trong `AppContext` sang mã chuẩn BCP-47 (`vi-VN`, `en-US`, `zh-CN`, `km-KH`, `ja-JP`).
2. **Lớp 2 — Server-Side Audio Transcription (`gemini-3.5-transcribe`):**
   - Kích hoạt tự động khi trình duyệt không có `SpeechRecognition`, khi lỗi `not-allowed` / `network`, hoặc khi người dùng bật **Chế độ Phương Ngữ Địa Phương / Chống Ồn Ngoài Vườn**.
   - Client ghi âm qua `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })` và `MediaRecorder` (`audio/webm` hoặc `audio/mp4`).
   - Gửi Base64 audio về endpoint `POST /api/gemini/transcribe` trên `server.ts`. Server gọi `@google/genai` với model `gemini-3.5-transcribe` kèm danh sách từ khóa nông nghiệp địa phương để tăng độ chính xác.

```ts
// Ví dụ Server Endpoint chuẩn SDK @google/genai (server.ts)
app.post('/api/gemini/transcribe', async (req, res) => {
  const { audioBase64, mimeType = 'audio/webm', language = 'vi' } = req.body;
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        { inlineData: { mimeType, data: audioBase64 } },
        {
          text: `Chép lời chính xác đoạn ghi âm hỏi đáp nông nghiệp bằng ngôn ngữ ${language}. Ưu tiên viết đúng tên cây trồng, sâu bệnh (rệp sáp, bọ trĩ, thán thư, xì mủ) và chế phẩm sinh học (Trichoderma, dầu Neem, NPK).`
        }
      ]
    }
  });
  return res.json({ transcript: response.text?.trim() || '' });
});
```

### 1.2 Bộ Định Tuyến Lệnh Điều Khiển Giọng Nói (Voice Command Intent Router)
Để phân biệt **nhập liệu hỏi đáp** với **điều khiển ứng dụng**, chạy bộ phân loại Intent nhẹ trước khi gửi tin nhắn vào khung chat:

| Nhóm lệnh (Intent) | Ví dụ câu nói tiếng Việt (Nam/Bắc) | Ví dụ đa ngôn ngữ | Hành động trong `App.tsx` |
| --- | --- | --- | --- |
| `NAV_GARDEN` | "Mở vườn của tôi", "Xem danh sách cây" | "Open my garden", "マイガーデンを開く" | `setActiveTab('garden')` |
| `NAV_DIAGNOSIS` | "Chụp ảnh khám bệnh", "Kiểm tra sâu bệnh" | "Scan plant disease", "检查植物病害" | `setActiveTab('diagnosis')` |
| `NAV_IDENTIFY` | "Nhận diện cây này", "Đây là cây gì" | "Identify this plant", "ស្គាល់រុក្ខជាតិនេះ" | `setActiveTab('identify')` |
| `NAV_WEATHER` | "Xem thời tiết hôm nay", "Trời có mưa không" | "Check garden weather", "今日の天気" | `setActiveTab('weather')` |
| `ACTION_WATER_DUE` | "Cây nào cần tưới nước", "Nhắc lịch tưới" | "Which plants need water?" | Đọc danh sách `plantsNeedingWater` qua TTS |
| `TOGGLE_HANDS_FREE` | "Bật chế độ rảnh tay", "Tắt đọc tự động" | "Turn on hands-free mode" | `toggleAutoSpeak()` |

### 1.3 Tổng Hợp Giọng Nói (TTS) & Chế Độ Làm Vườn Rảnh Tay
- **Client SpeechSynthesis (`ChatbotView.tsx`):**
  - Làm sạch Markdown (`text.replace(/[*#_`>\[\]]/g, '')`) và chuyển đơn vị viết tắt (`°C` → "độ C", `ml/l` → "mililit trên lít") để giọng đọc tự nhiên, không đọc nhầm ký tự đặc biệt.
  - Hỗ trợ tốc độ đọc (`0.8x`, `1.0x`, `1.2x`) lưu trong `localStorage` (`nongtro_voicespeed`).
- **Server TTS Dự Phòng (`gemini-3.8-flash-lite-tts`):**
  - Khi `window.speechSynthesis.getVoices()` không có giọng `km-KH` hoặc `vi-VN` đạt chất lượng trên thiết bị cũ, gọi endpoint server sử dụng `gemini-3.8-flash-lite-tts` (`responseModalities: ["AUDIO"]`, trả về WAV 24kHz mono 16-bit) và phát bằng `<audio>` / `AudioContext`.

### 1.4 Quyền Micro, Bảo Mật & Môi Trường Iframe
- **HTTP Security Header (`src/lib/serverSecurity.ts`):** Đã khai báo `Permissions-Policy: camera=(self), microphone=(self), geolocation=(self)`.
- **Kiểm tra ngữ cảnh an toàn:** Luôn kiểm tra `window.isSecureContext` và `navigator.mediaDevices?.getUserMedia`.
- **Xử lý lỗi thân thiện:** Không dùng `window.alert`; hiển thị banner hướng dẫn cấp quyền micro ngay trong `ChatbotView` khi gặp `not-allowed` hoặc `audio-capture`.

---

## 02. Hỗ Trợ Nhiều Ngôn Ngữ Địa Phương & Phương Ngữ Vùng Miền

### 2.1 Bảng Ánh Xạ Ngôn Ngữ & Giọng Đọc Chuẩn BCP-47

| Mã UI (`LanguageCode`) | Ngôn ngữ / Khu vực | Mã STT (`SpeechRecognition.lang`) | Mã TTS (`SpeechSynthesisUtterance.lang`) | Nhãn Gemini Prompt |
| --- | --- | --- | --- | --- |
| `vi` | Tiếng Việt (Bắc – Trung – Nam) | `vi-VN` | `vi-VN` | `Tiếng Việt (Vietnamese)` |
| `en` | English (US / SEA / Global) | `en-US` (fallback `en-GB`) | `en-US` | `English` |
| `zh` | 中文简体 (Phổ thông / Hoa kiều) | `zh-CN` | `zh-CN` | `Simplified Chinese (简体中文)` |
| `km` | ភាសាខ្មែរ (Khmer / ĐBSCL) | `km-KH` (+ ưu tiên `gemini-3.5-transcribe`) | `km-KH` (+ fallback server TTS) | `Khmer (ភាសាខ្មែរ)` |
| `ja` | 日本語 (Nhật Bản) | `ja-JP` | `ja-JP` | `Japanese (日本語)` |

### 2.2 Bộ Chuẩn Hóa Phương Ngữ & Thuật Ngữ Nông Nghiệp Địa Phương
Khi nông dân nói nhanh bằng giọng miền Nam, miền Trung hoặc miền Bắc, cùng một bộ phận cây hay sâu bệnh có thể được gọi bằng nhiều từ khác nhau. Cần đặt một lớp **Dialect Normalizer** trước khi tra cứu `offlineChatKnowledge.ts` và làm giàu ngữ cảnh cho Chatbot:

| Từ địa phương / Khẩu ngữ | Chuẩn hóa thuật ngữ nông học | Ngữ cảnh áp dụng |
| --- | --- | --- |
| *bông, nụ bông* | hoa, nụ hoa | Sầu riêng, cây ăn trái, hoa kiểng |
| *trái, đơm trái* | quả, đậu quả | Cà chua, ớt, dưa leo, cây có múi |
| *đọt non, tượt, chồi* | chồi non, ngọn non | Tỉa cành, nhận diện bọ trĩ |
| *rầy phấn, rệp bông, con rệp trắng* | rệp sáp (*Pseudococcidae*) | Phác đồ dầu Neem / cồn 70° |
| *nứt thân chảy mủ, xì mủ* | bệnh xì mủ do nấm *Phytophthora* | Sầu riêng, cam, bưởi |
| *chết ẻo, héo rũ đột ngột* | héo xanh vi khuẩn / lở cổ rễ | Cà chua, ớt, rau ăn lá |
| *bị nghẹt rễ, lèn đất* | úng nước, thiếu oxy vùng rễ | Thoát nước chậu, trộn trấu hun/perlite |
| *phân bò hoai, phân trùn* | phân hữu cơ ủ hoai mục | Lịch bón lót & bón thúc |

### 2.3 Chiến Lược Giảm Sai Số Nhận Diện Giọng Nói Địa Phương
1. **Giữ nguyên câu gốc + đính kèm bản chuẩn hóa:** Không ghi đè làm mất sắc thái vùng miền; gửi cả câu nói gốc và từ khóa đã chuẩn hóa vào prompt Gemini.
2. **Xác nhận nhanh khi độ tin cậy thấp (`confidence < 0.72`):** Hiển thị gợi ý chỉnh sửa 1 chạm ngay trên ô nhập văn bản trước khi bấm gửi (hoặc đếm ngược 2 giây trong chế độ rảnh tay để người dùng kịp nói "Hủy").
3. **Dự phòng đa phương ngữ tiếng Khmer (`km-KH`):** Do nhiều trình duyệt desktop không tích hợp sẵn bộ nhận diện `km-KH` offline, tự động chuyển sang ghi âm `MediaRecorder` + `gemini-3.5-transcribe` để đảm bảo độ chính xác cho nông dân vùng Đồng bằng Sông Cửu Long và Campuchia.

---

## 03. Tối Ưu Hóa Chatbot Phản Hồi Chính Xác Về Chăm Sóc Cây Trồng

### 3.1 Tiêm Ngữ Cảnh Vườn Thực Tế (Garden Context Injection)
Thay vì để chatbot trả lời chung chung, hãy đính kèm dữ liệu thời gian thực từ `AppContext` vào payload `POST /api/gemini/chat`:
- **Danh sách cây đang trồng (`plants`):** Tên cây, tên khoa học, độ ẩm đất hiện tại (`soilMoisturePercent`), chu kỳ tưới (`wateringFrequencyDays`), điểm sức khỏe (`healthScore`), vị trí trồng (`location`).
- **Thời tiết địa phương (`weather` & `farmLocation`):** Nhiệt độ, độ ẩm không khí, lượng mưa, cảnh báo thời tiết cực đoan.
- **Lịch sử chẩn đoán bệnh gần nhất:** Nếu cây vừa quét bệnh trên Firebase, tự động nhắc tên bệnh để bác sĩ AI nối tiếp lộ trình điều trị.

```ts
// Cấu trúc payload tối ưu gửi từ ChatbotView.tsx -> /api/gemini/chat
{
  messages: recentHistory.slice(-8), // Giữ tối đa 8 lượt gần nhất để giảm độ trễ
  userMessage: normalizedTranscript,
  language,
  gardenContext: {
    location: farmLocation.name,
    weather: { temp: weather.temp, humidity: weather.humidity, condition: weather.condition },
    plants: plants.slice(0, 12).map(p => ({
      name: p.name,
      moisture: p.soilMoisturePercent,
      wateringDays: p.wateringFrequencyDays,
      healthScore: p.healthScore
    }))
  }
}
```

### 3.2 Cấu Trúc System Instruction Chuẩn Kỹ Sư Nông Nghiệp
Tối ưu `SYSTEM_INSTRUCTION_EXPERT` trong `server.ts` theo quy chuẩn 5 phần giúp câu trả lời vừa chính xác chuyên môn vừa dễ nghe qua loa (Voice-Friendly):

1. **Chẩn đoán & Nguyên nhân cốt lõi (1–2 câu ngắn):** Xác định tác nhân (nấm, vi khuẩn, côn trùng, thiếu dinh dưỡng, tưới dư nước).
2. **Kiểm tra đối chiếu trên cây thực tế:** Nhắc người dùng kiểm tra mặt dưới lá, độ ẩm đất 3cm dưới bề mặt, hoặc lỗ thoát nước.
3. **Phác đồ xử lý sinh học / hữu cơ ưu tiên:** Ghi rõ tỷ lệ pha dễ nhớ (ví dụ: *5ml dầu Neem + 3ml xà phòng sinh học / 1 lít nước*), thời điểm phun (chiều mát), tần suất (5–7 ngày/lần).
4. **An toàn thuốc BVTV & Thời gian cách ly (PHI):** Chỉ gợi ý hoạt chất phổ biến khi bệnh nặng và **luôn cảnh báo ngừng phun trước thu hoạch** với rau ăn lá/trái cây.
5. **Tối ưu độ dài cho chế độ Giọng nói (`voiceMode: true`):** Khi người dùng hỏi bằng micro, ưu tiên câu ngắn, rõ ý, hạn chế bảng Markdown phức tạp để `speechSynthesis` đọc mạch lạc dưới 25 giây; hỏi thêm 1 câu làm rõ nếu triệu chứng còn mơ hồ.

### 3.3 Cấu Hình Model & Độ Trễ Trên Server (`@google/genai`)
- **Hội thoại giọng nói nhanh:** Dùng `gemini-4-hydrogen` với `thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }` để phản hồi nhanh (< 1.5 giây), giữ trải nghiệm trò chuyện tự nhiên ngoài vườn.
- **Tình huống bệnh phức tạp nhiều yếu tố:** Nâng lên `ThinkingLevel.MEDIUM` hoặc `HIGH` khi người dùng gửi kèm nhiều triệu chứng chéo hoặc ảnh chẩn đoán.
- **Cơ chế chịu lỗi & Offline:** Tự động fallback sang `gemini-3.1-flash-lite` khi `503`/`429`, và fallback sang `findOfflineAgriculturalAnswer()` (`src/utils/offlineChatKnowledge.ts`) với bộ chấm điểm đa từ khóa khi mất kết nối mạng hoàn toàn.

---

## 04. Danh Sách Kiểm Tra Triển Khai & Chỉ Số Đánh Giá (QA Checklist)

- [ ] **Độ trễ Voice-to-Answer:** Từ lúc dừng nói đến khi loa bắt đầu đọc câu trả lời $\le 2.0\text{s}$ (Web Speech + `ThinkingLevel.LOW`).
- [ ] **Độ phủ ngôn ngữ địa phương:** Kiểm thử đủ 5 ngôn ngữ (`vi`, `en`, `zh`, `km`, `ja`) và tối thiểu 15 từ khóa phương ngữ Nam–Trung–Bắc.
- [ ] **An toàn câu trả lời nông nghiệp:** 100% câu trả lời có nhắc biện pháp hữu cơ trước và không khuyến cáo liều lượng hóa chất vượt ngưỡng trên cây ăn quả/rau sạch.
- [ ] **Khả năng dùng khi mất mạng:** Khi bật chế độ Offline, Chatbot vẫn trả lời được 6 nhóm chủ đề cốt lõi bằng đúng ngôn ngữ đang chọn.
