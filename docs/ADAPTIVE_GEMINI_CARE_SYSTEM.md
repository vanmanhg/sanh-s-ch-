# Hệ Thống Đề Xuất Chăm Sóc Cây Trồng Thích Ứng Với Gemini (Adaptive Care Scheduler)

Tài liệu này mô tả kiến trúc kỹ thuật của hệ thống đề xuất lịch tưới nước và bón phân tự động cho từng loại cây trong **MyGardenView**, kết hợp dữ liệu **Nhật ký tăng trưởng (Growth Journal)** và **Lịch sử thời tiết cục bộ (Local Weather History)** thông qua mô hình **Gemini (`gemini-4-hydrogen`)**.

---

## 1. Kiến Trúc Tổng Quan & Luồng Dữ Liệu

```text
+----------------------------------+     +---------------------------------------+
| 1. Dữ liệu Nhật ký Tăng trưởng   |     | 2. Lịch sử Thời tiết Cục bộ          |
| - Plant.growthHistory            |     | - Ring Buffer nongtro_weather_history |
| - Firestore growthJournals       |     | - Trạm thời tiết /api/weather/live    |
| - IndexedDB Pending Journals     |     | - Dự báo 7 ngày (temp, rainMm, UV)    |
| - Plant.careLogs & Soil Trend 7d |     +-------------------+-------------------+
+----------------+-----------------+                         |
                 |                                           |
                 +---------------------+---------------------+
                                       |
                                       v
                [ src/utils/adaptiveCareScheduler.ts ]
         Chuẩn hóa vận tốc sinh trưởng (cm/tuần, Δ lá, xu hướng sức khỏe)
         & Chỉ số áp lực vi khí hậu (avgTemp, mưa tích lũy, ngày nắng gắt)
                                       |
                                       v
           [ POST /api/gemini/garden-care-schedule (server.ts) ]
           - GoogleGenAI SDK (@google/genai) + model: gemini-4-hydrogen
           - ThinkingLevel.LOW + Type.OBJECT responseSchema bắt buộc
           - Hỗ trợ đa ngôn ngữ (vi, en, zh, km, ja)
                                       |
                                       v
          [ GardenGeminiScheduleModal.tsx trong MyGardenView ]
                                       |
                 +---------------------+---------------------+
                 | 1-Click Áp Dụng (Single hoặc Toàn vườn)   |
                 v                                           v
  [ AppContext.applyPlantCareSchedule ]      [ syncAppliedScheduleToLocalPlanner ]
  - Cập nhật wateringFrequencyDays           - Cập nhật nongtro_care_plans
  - Cập nhật fertilizingFrequencyDays        - Tạo tác vụ water/fertilize theo nextDatesIso
  - Cập nhật ngưỡng ẩm đất & lưu lượng nước - Ghi IndexedDB (CareGuidesSnapshot)
  - Đẩy Offline Outbox nếu mất mạng         - Đồng bộ tức thì sang AR Care Overlay
```

---

## 2. Thu Thập & Chuẩn Hóa Dữ Liệu Đầu Vào (`src/utils/adaptiveCareScheduler.ts`)

### 2.1. Bộ đệm vòng Lịch sử Thời tiết Cục bộ (`nongtro_weather_history_v1`)
- Mỗi khi `AppContext` cập nhật `weather` từ `/api/weather/live` hoặc chuyển trạm thành phố, `recordWeatherSnapshot(weather)` tự động lưu bản ghi ngày (`YYYY-MM-DD`) theo khu vực gồm: nhiệt độ, độ ẩm không khí, lượng mưa đo được (`rainfallMm`), tốc độ gió, chỉ số UV và trạng thái thời tiết (lưu tối đa 28 bản ghi gần nhất).
- `buildWeatherContextPayload(weather)` tổng hợp:
  - Lịch sử quan sát 7 ngày gần nhất từ bộ đệm cục bộ.
  - Chuỗi dự báo 7 ngày tiếp theo (`forecast7d`).
  - Các chỉ số tổng hợp: `avgTempC`, `avgHumidityPct`, `totalObservedRainfallMm`, `forecastRainMm7d`, `maxUvIndex`, `heatStressDays`, `rainyDays`.

### 2.2. Tổng hợp Chỉ số Nhật ký Tăng trưởng (`buildPlantTelemetryList`)
Với mỗi cây trong `MyGardenView`, bộ tổng hợp gộp đồng bộ 3 nguồn:
1. `plant.growthHistory` (chỉ số chiều cao, số lá, sức khỏe cục bộ).
2. `GrowthJournalRecord[]` từ Firestore (khi người dùng đăng nhập).
3. `OfflinePendingJournalRecord[]` từ IndexedDB (các ghi chép ngoại tuyến chưa kịp đồng bộ).

Các chỉ số sinh học được tính toán trước khi gửi lên Gemini:
- **`heightDeltaCm` & `heightRateCmPerWeek`**: Vận tốc tăng chiều cao theo tuần.
- **`leafDelta` & `latestVitality`**: Biến động số lá và trạng thái sinh trưởng (`thriving`, `steady`, `needs_care`, `flowering`).
- **`healthTrend`**: Phân loại xu hướng (`improving`, `stable`, `declining`).
- **`daysSinceLastWatered` / `daysSinceLastFertilized` & `soilMoistureTrend7d`**: Phản ánh độ trễ chăm sóc và tốc độ thoát hơi ẩm đất thực tế.

---

## 3. Động Cơ Đề Xuất Gemini Phía Máy Chủ (`POST /api/gemini/garden-care-schedule`)

- Tệp thực thi: `server.ts`, bảo vệ bởi `aiRateLimiter` và gọi qua `generateContentWithRetry` với `model: 'gemini-4-hydrogen'`.
- **Ràng buộc Schema (`Type.OBJECT`)**: Đảm bảo kết quả JSON chuẩn xác 100% cho mỗi cây:
  - `wateringSchedule`: `frequencyDays`, `optimalTimeOfDay`, `recommendedAmount`, `minMoistureThreshold`, `maxMoistureThreshold`, `nextDatesIso[]` (3 ngày kế tiếp chuẩn ISO), `adjustmentReason`.
  - `fertilizingSchedule`: `frequencyDays`, `recommendedFormula`, `dosagePerApplication`, `growthStageFocus`, `nextDatesIso[]`, `adjustmentReason`.
  - `growthWeatherDiagnosis`: Phân tích mối tương quan giữa tốc độ sinh trưởng thực tế và biến động thời tiết.
  - `confidenceScore` (40–100) & `careAlerts` (cảnh báo tưới thừa khi mưa lớn, điều chỉnh NPK theo giai đoạn ra lá/ra hoa).
- Kết quả được chuẩn hóa biên độ an toàn (clamping) trên server trước khi trả về client và được lưu đệm vào `nongtro_gemini_care_schedules_v1` để xem lại ngoại tuyến. Nếu API gặp sự cố hoặc ngoại tuyến, giao diện hiển thị thông báo lỗi/ngoại tuyến minh bạch thay vì ngụy tạo dữ liệu AI.

---

## 4. Tích Hợp Trên `MyGardenView`, `Care Planner` & `AR Overlay`

- Trong `MyGardenView.tsx`, người dùng có thể kích hoạt `GardenGeminiScheduleModal` theo từng cây (nút trên thẻ cây và trong chi tiết cây) hoặc phân tích hàng loạt tối đa 8 cây qua nút **Lịch Gemini** ở thanh tổng quan.
- Khi nhấn **Áp Dụng Lịch** (hoặc **Áp Dụng Tất Cả**):
  1. `applyPlantCareSchedule()` cập nhật trực tiếp tần suất tưới, tần suất bón phân, lượng nước khuyến nghị, loại phân bón và ngưỡng độ ẩm đất mục tiêu trên cây trong `AppContext` (kèm hàng đợi `offlineOutbox` nếu mất mạng).
  2. `syncAppliedScheduleToLocalPlanner()` cập nhật `nongtro_care_plans`, tái tạo tác vụ `water` và `fertilize` mới vào `nongtro_care_tasks` (và IndexedDB `saveOfflineCareGuidesSnapshot`), giúp **Auto Care Planner** và **AR Garden Care Overlay** (`localCareOverlay.ts`) hiển thị ngay lịch chăm sóc mới nhất.
