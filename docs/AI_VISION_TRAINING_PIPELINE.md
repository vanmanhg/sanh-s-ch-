# Quy Trình Triển Khai AI Thị Giác: Huấn Luyện, Camera, Tiền Xử Lý & Khuyến Nghị (Nông Trợ Xanh AI)

> **Phạm vi:** Nhận diện giống cây trồng (`PlantIdentifyView.tsx`), Chẩn đoán sâu bệnh qua ảnh (`DiseaseDiagnosisView.tsx`), Phân tích đa phương thức máy chủ (`server.ts`: `POST /api/gemini/plant-vision`, `/api/gemini/identify`, `/api/gemini/diagnose`) và Sàng lọc ngoại tuyến (`src/utils/offlineOutbox.ts`).

---

## 1. Kiến Trúc Huấn Luyện & Triển Khai Mô Hình Lai 2 Nhánh (Hybrid Edge + Cloud AI)

Để ứng dụng vừa đạt độ chính xác cao khi phân biệt các loài cây Việt Nam lẫn hàng trăm loại sâu bệnh phức tạp, vừa vẫn phản hồi tức thì khi mất sóng 3G/4G ngoài vườn, hệ thống kết hợp **2 nhánh mô hình**:

### 1.1 Quy trình chuẩn bị dữ liệu & Huấn luyện mô hình nhận diện + sâu bệnh (Offline/MLOps Pipeline)
1. **Thu thập & Làm giàu Tập dữ liệu Nông nghiệp Đa vùng:**
   - **Nguồn nền tảng:** PlantVillage (~54.000 ảnh 38 lớp cây/bệnh chuẩn) kết hợp PlantDoc (ảnh thực địa phức tạp có nền đất, lá chồng chéo).
   - **Dữ liệu bản địa Việt Nam (Field Collection):** Thu thập ảnh cây trồng phổ biến tại ĐBSCL, Đông Nam Bộ, Tây Nguyên và miền Bắc (Sầu riêng Ri6/Monthong, Cà chua bi, Ớt hiểm, Dưa leo, Bưởi da xanh, Phong lan, Monstera) gắn nhãn theo 5 bộ phận (`whole | leaf | stem | root | flower_fruit`) và 4 mức độ (`Khỏe mạnh | Nhẹ | Trung bình | Nghiêm trọng`).
   - **Quy tắc gán nhãn chéo 2 chuyên gia:** Phân biệt rõ các ca dễ nhầm lẫn giữa **thiếu dinh dưỡng sinh lý** (vàng lá gân xanh thiếu Mg/Fe) với **bệnh truyền nhiễm** (vàng lá Greening/nấm rễ) để tạo dữ liệu mẫu đối chứng (`differentialDiagnoses`).
2. **Tiền xử lý & Tăng cường dữ liệu huấn luyện (Training Augmentation):**
   - Chuẩn hóa kích thước đầu vào (`224×224` cho nhánh nhẹ ONNX/TFLite, `384×384` cho phân loại chi tiết) với chuẩn hóa Mean/Std ImageNet.
   - Augmentation mô phỏng điều kiện đồng ruộng: xoay ngẫu nhiên ±35°, lật ngang, biến thiên nhiệt màu & độ sáng nắng gắt / bóng râm (±25%), che khuất một phần tán lá (Cutout), thêm nhiễu hạt camera điện thoại phổ thông.
3. **Huấn luyện đa tác vụ & Tinh chỉnh (Multi-Task Training & Evaluation):**
   - **Nhánh 1 — Mô hình nhẹ trên thiết bị (On-Device Chromatic & MobileNetV3/YOLO-Nano Screening):** Học phân loại nhanh 4 nhóm dấu hiệu phổ biến nhất (diệp lục xanh, vàng lá chlorosis, đốm nâu hoại tử, phấn trắng/rệp sáp), đóng gói nhẹ để chạy không cần mạng trong `analyzePlantPhotoOffline()`.
   - **Nhánh 2 — Mô hình Thị giác Đa phương thức Đám mây (Structured Vision API):** Kết hợp Prompt Engineering chuyên ngành Thực vật học + Bệnh học Thực vật trên `gemini-4-hydrogen` với ép cấu trúc JSON `Type.OBJECT` (`responseSchema`) và bộ quy tắc cách ly an toàn PHI.
   - **Chỉ số đánh giá (Validation Metrics):** Đánh giá `Macro F1-Score` trên ảnh thực địa có nền nhiễu, ưu tiên **Recall >= 92%** đối với các bệnh lây lan nhanh (`spreadRisk: high`, như xì mủ Phytophthora, héo xanh vi khuẩn) để giảm thiểu bỏ sót ca nguy hiểm.

---

## 2. Tích Hợp Camera Kép Đa Thiết Bị (Dual-Mode Camera Integration)

Trong `PlantIdentifyView.tsx` và `DiseaseDiagnosisView.tsx`, module camera được thiết kế tương thích 100% từ iOS Safari đến Android phổ thông:

1. **Chế độ Live Camera WebRTC (`getUserMedia`):**
   - Yêu cầu `facingMode: cameraFacing` (mặc định `'environment'` — camera sau), độ phân giải mục tiêu `width: { ideal: 1280 }, height: { ideal: 720 }`.
   - Hỗ trợ nút đổi camera trước/sau (`SwitchCamera`) và khung ngắm trung tâm hướng dẫn người dùng giữ khoảng cách 15–30 cm rõ gân lá/vết bệnh.
   - Theo dõi sự kiện `onCanPlay` / `readyState` kèm dọn dẹp `stream.getTracks().forEach(t => t.stop())` khi đóng modal để tránh giữ khóa phần cứng và hao pin.
2. **Fallback Camera Native (`<input type="file" accept="image/*" capture="environment">`) & Kéo Thả Tập Tin:**
   - Tự động mở máy ảnh mặc định của hệ điều hành nếu trình duyệt bị hạn chế quyền WebRTC (iFrame/Sandbox hoặc WebView).

---

## 3. Quy Trình Xử Lý Hình Ảnh Đầu Vào Phía Client (Input Image Pipeline)

Mỗi bức ảnh sau khi chụp hoặc tải lên đều đi qua pipeline Canvas chuẩn hóa (`prepareImageDataUrl`) trước khi gửi phân tích hoặc lưu trữ:

1. **Giải mã & Kiểm tra kích thước tối thiểu:** Từ chối ảnh hỏng (`naturalW < 16` hoặc `naturalH < 16`).
2. **Đo độ sáng phát hiện khung hình đen (`Luminance Probe 24×24`):**
   - Vẽ mẫu thu nhỏ `24×24` để tính trung bình `(R + G + B) / 3`. Nếu `< 6`, gắn cờ `isNearBlack = true` và yêu cầu chụp lại ở nơi đủ sáng, tiết kiệm hoàn toàn chi phí mạng và API.
3. **Phân luồng hai kích thước (Dual-Resolution Output):**
   - **Luồng phân tích AI (`maxDim: 1280px`, JPEG quality `0.85`):** Đảm bảo đủ chi tiết sợi nấm, bào tử hoặc côn trùng nhỏ (bọ trĩ, rệp sáp) nhưng dung lượng truyền qua 3G/4G vẫn gọn nhẹ (~120–240 KB).
   - **Luồng xem trước & Lưu trữ Đám mây (`maxDim: 320px`, JPEG quality `0.62`):** Sinh `thumbnailDataUrl` **≤ 145 KB** khớp hoàn toàn ràng buộc dung lượng tối đa `150.000` byte trong `firestore.rules`.
4. **Sàng lọc ngoại tuyến tức thì (Khi `isOffline = true`):**
   - Chạy `measurePhotoChromaticMetrics` trên lưới `64×64` (RGB → HSL) trích xuất 4 tỷ lệ sắc tố lá, xuất kết quả sàng lọc ngay trong `< 80 ms` và đưa ảnh vào `offlineScans` + `outbox` (`plantScan`) để AI đám mây tự tinh chỉnh lại khi có Internet.

---

## 4. Từ Kết Quả Phân Tích Đến Khuyến Nghị Chăm Sóc & Điều Trị Hành Động Hóa

API `POST /api/gemini/plant-vision` trả về JSON nghiêm ngặt gồm 2 phần gắn liền hành động thực tế trong ứng dụng:

| Nhóm trường kết quả (`responseSchema`) | Hành động chuyển hóa trực tiếp trên Giao diện Người dùng |
| :--- | :--- |
| `name`, `scientificName`, `wateringFrequencyDays`, `lightRequirement`, `soilType` | Nút **1 chạm thêm vào Vườn (`addPlant`)** → Lưu vào IndexedDB `localPlants` & tự tạo lịch chăm sóc Cloud SQL (`POST /api/care-plans`). |
| `isHealthy`, `severity`, `affectedAreaPercent`, `spreadRisk`, `quarantineRecommended` | Hiển thị cảnh báo mức độ khẩn cấp (`urgent | monitor | safe`) kèm khuyến nghị **cách ly cây bệnh** nếu nguy cơ lây lan cao. |
| `differentialDiagnoses[]` | Bảng chẩn đoán phân biệt giúp nông dân đối chiếu dấu hiệu tránh trị nhầm thiếu dinh dưỡng với nấm/vi khuẩn. |
| `treatmentSteps[]`, `organicTreatment[]`, `chemicalTreatment[]`, `followUpDays` | Tự động tạo chuỗi nhắc việc xử lý từng bước (Ngày 1, Sau 48h, Kiểm tra lại sau `followUpDays` ngày), ưu tiên phác đồ hữu cơ và lưu hồ sơ vào Firestore `/diagnoses`. |
| Phản hồi âm thanh (`HandsFreeVoiceAssistant` / `ChatbotView`) | Đọc to phác đồ điều trị qua loa ngoài cho nông dân ngoài ruộng và cho phép hỏi tiếp Bác Sĩ AI kèm ngữ cảnh ảnh vừa quét. |
