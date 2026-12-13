import { Language } from '../types';

export interface OfflineQAPair {
  keywords: string[];
  answers: Record<Language, string>;
  category: 'compost' | 'disease' | 'water' | 'fertilizer' | 'fruit' | 'general';
}

export const OFFLINE_AGRICULTURAL_QA: OfflineQAPair[] = [
  {
    category: 'compost',
    keywords: [
      'ủ phân', 'rác bếp', 'compost', 'hữu cơ', 'phân chuồng', '堆肥', 'kitchen waste', 'ជីកំប៉ុស', 'コンポスト', '生ごみ',
      'ปุ๋ยหมัก', 'เศษอาหาร', 'kompos', 'sisa dapur', 'खाद', 'कंपोस्ट', 'adubo orgânico', 'compostagem',
    ],
    answers: {
      vi: `🌿 **Kỹ thuật ủ phân rác nhà bếp không mùi hôi tại nhà:**
1. **Thu gom:** Vỏ rau củ, bã cà phê, vỏ chuối, lá cây khô. Tuyệt đối tránh thịt, cá tươi sống và dầu mỡ.
2. **Cắt nhỏ:** Băm vụn rác hữu cơ để vi sinh vật phân hủy nhanh gấp 3 lần.
3. **Phối trộn tỷ lệ vàng:** 3 phần rác nâu (lá khô, mùn cưa, trấu hun) : 1 phần rác xanh (vỏ rau quả).
4. **Bổ sung men vi sinh:** Rắc 1 nắm nấm đối kháng *Trichoderma* hoặc chế phẩm EM/IMO.
5. **Độ ẩm lý tưởng:** Giữ ẩm như miếng mút vắt ráo (55-60%). Đậy kín, đảo đều mỗi tuần 1 lần. Sau 3-4 tuần bạn sẽ có phân mùn đen giàu dinh dưỡng an toàn tuyệt đối!`,
      en: `🌿 **Odorless Home Kitchen Composting Guide:**
1. **Collect:** Vegetable scraps, fruit peels, coffee grounds, eggshells, dried leaves (avoid meats, dairy, and oils).
2. **Chop Small:** Finely shred materials to triple microbial breakdown speed.
3. **Golden Ratio:** 3 parts brown (dry leaves, saw dust, rice husks) to 1 part green (kitchen scraps).
4. **Inoculate:** Add a handful of Trichoderma or EM microorganisms to accelerate fermentation and prevent odor.
5. **Moisture:** Keep damp like a wrung-out sponge (55-60%). Turn once a week. In 3-4 weeks, you will have rich, crumbly organic compost!`,
      zh: `🌿 **无臭家庭厨余堆肥制作指南：**
1. **收集原料：** 蔬菜果皮、咖啡渣、香蕉皮、落叶（严禁放入生肉、鱼骨及重油脂）。
2. **切碎处理：** 将厨余剪成2-3厘米碎片，显著加快微生物分解。
3. **黄金配比：** 3份棕色碳质材料（干树叶、稻壳、椰糠）配1份绿色氮质材料（厨余果蔬）。
4. **添加菌种：** 拌入少许哈茨木霉菌或EM菌剂，消除异味并抑制有害杂菌。
5. **湿度管理：** 保持手握成团、指缝不滴水状态（湿度55-60%）。每周翻堆一次，3-4周即可获得黝黑肥沃的优质有机腐殖土！`,
      km: `🌿 **ការធ្វើជីកំប៉ុសពីកាកសំណល់ផ្ទះបាយដោយគ្មានក្លិនស្អុយ៖**
1. **ប្រមូលសម្ភារៈ៖** សម្បកបន្លែ ផ្លែឈើ កាកកាហ្វេ និងស្លឹកឈើស្ងួត (ជៀសវាងសាច់ ត្រី និងខ្លាញ់)។
2. **កាត់ឲ្យតូចៗ៖** ចិញ្ច្រាំកាកសំណល់ឲ្យម៉ត់ ដើម្បីឲ្យបាក់តេរីរលួយបានលឿន។
3. **សមាមាត្រ៖** ស្លឹកឈើស្ងួត ៣ ភាគ + កាកសំណល់បន្លែ ១ ភាគ។
4. **បន្ថែមមេជី៖** ដាក់ផ្សិត Trichoderma ឬ EM ដើម្បីបំបាត់ក្លិនស្អុយ។
5. **រក្សាសំណើម៖** ស្រោចទឹកល្មមសើម។ ក្រោយរយៈពេល ៣-៤ សប្តាហ៍ អ្នកនឹងទទួលបានជីសរីរាង្គល្អបំផុត!`,
      ja: `🌿 **無臭・家庭用生ごみコンポストの作り方：**
1. **材料の分別：** 野菜くず、果物の皮、コーヒーかす、落ち葉を使用（肉・魚・油分は避けてください）。
2. **細かく刻む：** 2〜3cmに刻むことで微生物による分解速度が約3倍になります。
3. **黄金比率：** 炭素源3（落ち葉・もみ殻くん炭・おがくず）：窒素源1（生ごみ）で混ぜ合わせます。
4. **菌床を追加：** トリコデルマ菌やEMぼかしをひと握り混ぜると悪臭を防ぎ発酵が早まります。
5. **水分管理：** 軽く握って水が垂れない程度（55〜60%）を保ち、週1回切り返せば3〜4週間で良質な有機堆肥が完成します！`,
      th: `🌿 **วิธีทำปุ๋ยหมักเศษอาหารในครัวแบบไร้กลิ่นเหม็น:**
1. **คัดแยกวัตถุดิบ:** เปลือกผักผลไม้ กากกาแฟ เปลือกกล้วย ใบไม้แห้ง (หลีกเลี่ยงเนื้อสัตว์ นม และน้ำมัน)
2. **สับให้ละเอียด:** หั่นเป็นชิ้นเล็ก 2-3 ซม. เพื่อเร่งการย่อยสลายของจุลินทรีย์ให้เร็วขึ้น 3 เท่า
3. **สัดส่วนทองคำ:** เศษวัสดุสีน้ำตาล 3 ส่วน (ใบไม้แห้ง แกลบดำ ขี้เลื่อย) ต่อเศษพืชสีเขียว 1 ส่วน
4. **เติมหัวเชื้อจุลินทรีย์:** โรยเชื้อราไตรโคเดอร์มา (*Trichoderma*) หรือจุลินทรีย์ EM เพื่อช่วยย่อยสลายและดับกลิ่น
5. **คุมความชื้น:** รักษาความชื้นให้หมาดประมาณ 55-60% กลับกองสัปดาห์ละ 1 ครั้ง ภายใน 3-4 สัปดาห์จะได้ปุ๋ยหมักอินทรีย์คุณภาพเยี่ยม!`,
      ms: `🌿 **Panduan Kompos Sisa Dapur Tanpa Bau di Rumah:**
1. **Kumpul Bahan:** Sisa sayur, kulit buah, serbuk kopi, kulit telur, daun kering (elakkan daging, ikan, dan minyak).
2. **Cincang Halus:** Potong kecil 2-3cm untuk mempercepatkan penguraian mikrob hingga 3 kali ganda.
3. **Nisbah Emas:** 3 bahagian bahan perang (daun kering, sekam bakar, habuk kayu) kepada 1 bahagian bahan hijau (sisa dapur).
4. **Tambah Mikrob Baik:** Campurkan sedikit kulat *Trichoderma* atau bakteria EM untuk mengelakkan bau busuk.
5. **Kawal Kelembapan:** Kekalkan lembap seperti span yang diperah (55-60%). Gaul seminggu sekali untuk menghasilkan kompos organik subur dalam 3-4 minggu!`,
      id: `🌿 **Panduan Membuat Kompos Sisa Dapur Tanpa Bau:**
1. **Kumpulkan Bahan:** Sisa sayuran, kulit buah, ampas kopi, cangkang telur, dan daun kering (hindari daging, susu, dan minyak).
2. **Cacah Halus:** Potong kecil 2-3 cm agar mikroorganisme mengurai bahan 3 kali lebih cepat.
3. **Rasio Emas:** 3 bagian bahan cokelat (daun kering, sekam bakar, serbuk gergaji) berbanding 1 bagian bahan hijau (sisa dapur).
4. **Tambahkan Bioaktivator:** Taburkan segenggam *Trichoderma* atau larutan EM4 untuk mempercepat fermentasi dan mencegah bau.
5. **Jaga Kelembapan:** Pertahankan kelembapan 55-60% dan aduk seminggu sekali. Dalam 3-4 minggu, kompos organik hitam siap dipakai!`,
      hi: `🌿 **घर पर बिना दुर्गंध रसोई कचरे से जैविक खाद (कंपोस्ट) बनाने की विधि:**
1. **सामग्री इकट्ठा करें:** सब्जियों के छिलके, फलों के छिलके, चाय-कॉफी की बची पत्ती, सूखी पत्तियां (मांस, डेयरी और तेल से बचें)।
2. **छोटे टुकड़ों में काटें:** तेजी से अपघटन के लिए सामग्री को 2-3 सेमी के छोटे टुकड़ों में काट लें।
3. **सही अनुपात:** 3 भाग भूरा कचरा (सूखे पत्ते, धान की भूसी, बुरादा) और 1 भाग हरा कचरा (रसोई के छिलके)।
4. **जीवाणु मिलाएं:** बदबू रोकने और जल्दी खाद बनाने के लिए *ट्राइकोडर्मा* या EM घोल मिलाएं।
5. **नमी नियंत्रण:** निचोड़े हुए स्पंज जैसी नमी (55-60%) रखें और सप्ताह में एक बार पलटें। 3-4 सप्ताह में उपजाऊ जैविक खाद तैयार हो जाएगी!`,
      pt: `🌿 **Guia de Compostagem Caseira Sem Mau Cheiro:**
1. **Separe os Resíduos:** Cascas de legumes e frutas, borra de café, cascas de ovo e folhas secas (evite carnes, laticínios e óleos).
2. **Pique Bem:** Triture os materiais em pedaços de 2-3 cm para acelerar a decomposição microbiana.
3. **Proporção Ideal:** 3 partes de matéria seca marrom (folhas secas, serragem, palha) para 1 parte de matéria verde úmida.
4. **Adicione Microrganismos:** Misture um punhado de *Trichoderma* ou composto EM para eliminar odores e acelerar a fermentação.
5. **Controle a Umidade:** Mantenha úmido como uma esponja torcida (55-60%) e revire 1 vez por semana. Em 3-4 semanas você terá húmus rico e saudável!`
    }
  },
  {
    category: 'disease',
    keywords: [
      'vàng lá', 'thối rễ', 'yellow leaves', 'root rot', 'ngập úng', '黄叶', '烂根', 'ស្លឹកលឿង', '黄葉', '根腐れ',
      'ใบเหลือง', 'รากเน่า', 'daun kuning', 'akar busuk', 'busuk akar', 'पीली पत्तियां', 'जड़ सड़न', 'folhas amarelas', 'podridão radicular',
    ],
    answers: {
      vi: `🍂 **Chẩn đoán & Xử lý hiện tượng vàng lá, thối rễ:**
- **Nguyên nhân phổ biến:** 80% do tưới quá nhiều làm bí rễ, đất thiếu oxy sinh nấm *Fusarium* hoặc *Pythium*.
- **Giải pháp khẩn cấp:**
  1. Ngừng tưới ngay lập tức. Dùng que gỗ xới nhẹ lớp đất mặt cho thoáng khí.
  2. Kiểm tra lỗ thoát nước đáy chậu. Nếu đất bết dính, hãy thay đất mới trộn 30% đá perlite hoặc trấu hun.
  3. Cắt bỏ rễ thối (màu đen, nhũn), ngâm gốc 10 phút vào dung dịch nấm đối kháng *Trichoderma* hoặc *Atonik* loãng rồi trồng lại.
  4. Đặt cây ở nơi râm mát 3-5 ngày để phục hồi rễ cám.`,
      en: `🍂 **Yellow Leaves & Root Rot Treatment:**
- **Primary Cause:** Over 80% is caused by overwatering and compacted soil depriving roots of oxygen, inviting *Fusarium* and *Pythium* fungi.
- **Immediate Steps:**
  1. Stop watering immediately. Gently aerate the topsoil using a wooden stick.
  2. Inspect drainage holes. Repot with high-drainage soil containing 30% perlite, pumice, or charred rice husks.
  3. Trim away black, mushy rotting roots with sterilized scissors. Treat root ball with Trichoderma bio-fungicide.
  4. Place plant in bright indirect light for 3-5 days while new root hairs regenerate.`,
      zh: `🍂 **植物黄叶与烂根的救治方案：**
- **核心病因：** 超过80%是由于盆土长期过湿、积水闷根导致根系缺氧，引发镰刀菌或腐霉菌侵染。
- **紧急施救步骤：**
  1. 立即控水断水，用小竹签轻轻松动表土加速水分蒸发。
  2. 检查花盆底部排水孔是否堵塞。若土壤已板结发黏，需洗根换土，加入30%珍珠岩或粗颗粒植料。
  3. 彻底修剪发黑发软的腐烂根须，并在多菌灵或哈茨木霉菌稀释液中浸泡消毒15分钟。
  4. 移至通风半阴处服盆缓苗3-5天，待萌发新白根后再恢复正常养护。`,
      km: `🍂 **វិធីព្យាបាលស្លឹកលឿង និងរលួយឫស៖**
- **មូលហេតុ៖** ការស្រោចទឹកច្រើនពេកធ្វើឲ្យដីស្អាប់ ខ្វះខ្យល់ និងកើតផ្សិត។
- **ដំណោះស្រាយ៖**
  1. ផ្អាកស្រោចទឹកជាបន្ទាន់។ ឆ្កឹះដីខាងលើឲ្យធូរ។
  2. ពិនិត្យរន្ធបង្ហូរទឹកបាតផើង។ បើដីដក់ទឹក ត្រូវប្តូរដីថ្មីដែលមានលាយផេះអង្កាម។
  3. កាត់ឫសដែលរលួយខ្មៅចោល រួចលាងជម្រះជាមួយថ្នាំផ្សិតជីវសាស្ត្រ Trichoderma។
  4. ដាក់ដើមឈើនៅកន្លែងម្លប់ ៣-៥ ថ្ងៃដើម្បីឲ្យឫសថ្មីដុះឡើងវិញ។`,
      ja: `🍂 **葉の黄変・根腐れの診断と対処法：**
- **主な原因：** 約80%は水のやり過ぎと排水不良による根の酸欠、およびフザリウム菌・ピシウム菌の繁殖です。
- **緊急対処ステップ：**
  1. 直ちに水やりを停止し、割り箸などで表土を軽くほぐして通気性を確保します。
  2. 鉢底穴の詰まりを確認し、土が硬く湿っている場合はパーライトやくん炭を30%混ぜた排水性の高い培養土に植え替えます。
  3. 黒く変色した腐敗根を消毒済みのハサミで切り落とし、トリコデルマ菌や殺菌剤の希釈液に根鉢を10分ほど浸します。
  4. 新しい白根が出るまで3〜5日間、風通しの良い半日陰で養生させてください。`,
      th: `🍂 **การวินิจฉัยและแก้ไขอาการใบเหลืองและรากเน่า:**
- **สาเหตุหลัก:** กว่า 80% เกิดจากการรดน้ำมากเกินไปจนดินแฉะขาดออกซิเจน ทำให้เชื้อรา *Fusarium* และ *Pythium* เข้าทำลายราก
- **วิธีแก้ไขเร่งด่วน:**
  1. หยุดรดน้ำทันที แล้วพรวนหน้าดินเบาๆ เพื่อเพิ่มการระบายอากาศ
  2. ตรวจรูระบายน้ำก้นกระถาง หากดินแน่นเกินไปให้เปลี่ยนดินใหม่ผสมเพอร์ไลต์หรือแกลบดำ 30%
  3. ตัดรากที่เน่าดำและนิ่มทิ้งด้วยกรรไกรสะอาด แล้วแช่โคนรากในสารละลายเชื้อราไตรโคเดอร์มา (*Trichoderma*) นาน 10 นาที
  4. วางต้นไม้ไว้ในที่ร่มรำไรอากาศถ่ายเท 3-5 วันเพื่อให้รากฝอยใหม่ฟื้นตัว`,
      ms: `🍂 **Rawatan Daun Kuning & Akar Busuk:**
- **Punca Utama:** Lebih 80% berpunca daripada siraman berlebihan dan tanah padat yang menyebabkan akar kekurangan oksigen lalu dijangkiti kulat *Fusarium* atau *Pythium*.
- **Langkah Segera:**
  1. Hentikan siraman serta-merta dan gemburkan permukaan tanah secara perlahan.
  2. Periksa lubang saliran pasu. Tukar kepada tanah yang mengandungi 30% perlit atau sekam padi bakar.
  3. Potong akar hitam yang reput menggunakan gunting steril, kemudian rendam pangkal akar dalam larutan bio-kulat *Trichoderma* selama 10 minit.
  4. Letakkan di kawasan teduh separa selama 3-5 hari supaya akar baharu pulih.`,
      id: `🍂 **Diagnosis & Penanganan Daun Menguning serta Busuk Akar:**
- **Penyebab Utama:** Lebih dari 80% disebabkan oleh penyiraman berlebih dan tanah padat yang kekurangan oksigen sehingga memicu jamur *Fusarium* dan *Pythium*.
- **Langkah Darurat:**
  1. Hentikan penyiraman segera dan gemburkan lapisan tanah atas agar sirkulasi udara membaik.
  2. Periksa lubang drainase pot. Ganti media tanam dengan campuran 30% perlit atau sekam bakar.
  3. Potong akar yang hitam dan lembek, lalu rendam akar dalam larutan hayati *Trichoderma* selama 10 menit sebelum ditanam ulang.
  4. Tempatkan tanaman di area teduh terang selama 3-5 hari hingga akar baru tumbuh kembali.`,
      hi: `🍂 **पीली पत्तियों और जड़ सड़न का उपचार:**
- **मुख्य कारण:** 80% से अधिक मामलों में अत्यधिक पानी देने और सख्त मिट्टी के कारण जड़ों को ऑक्सीजन नहीं मिलती, जिससे *फ्यूजेरियम* या *पाइथियम* फफूंद लग जाती है।
- **तत्काल उपचार:**
  1. तुरंत पानी देना बंद करें और ऊपरी मिट्टी की हल्की गुड़ाई करें ताकि हवा जा सके।
  2. गमले के जल निकासी छेद जांचें। मिट्टी चिपचिपी हो तो 30% परलाइट या धान की भूसी की राख मिलाकर मिट्टी बदलें।
  3. काली और गली हुई जड़ों को साफ कैंची से काट दें और जड़ों को 10 मिनट के लिए *ट्राइकोडर्मा* घोल में डुबोएं।
  4. नई जड़ों के विकास के लिए पौधे को 3-5 दिनों तक छांव में रखें।`,
      pt: `🍂 **Tratamento para Folhas Amarelas e Podridão Radicular:**
- **Causa Principal:** Mais de 80% dos casos ocorrem por excesso de rega e solo compactado, causando falta de oxigênio e proliferação de fungos como *Fusarium* e *Pythium*.
- **Passos Imediatos:**
  1. Pare a rega imediatamente e afofe levemente a camada superficial do solo para arejar.
  2. Verifique os furos de drenagem. Se o solo estiver encharcado, replante com substrato contendo 30% de perlita ou casca de arroz carbonizada.
  3. Corte as raízes escuras e moles com tesoura esterilizada e aplique solução biológica de *Trichoderma*.
  4. Mantenha a planta em sombra clara e ventilada por 3 a 5 dias para recuperação.`
    }
  },
  {
    category: 'disease',
    keywords: [
      'rệp sáp', 'bọ trĩ', 'mealybug', 'thrips', 'sâu bệnh', 'rầy', '蚧壳虫', '蓟马', 'សត្វល្អិត', 'カイガラムシ', 'アザミウマ', 'ニーム',
      'เพลี้ยแป้ง', 'เพลี้ยไฟ', 'สะเดา', 'kutu putih', 'koya', 'hama', 'कीट', 'मिलीबग', 'नीम', 'cochonilha', 'tripes', 'óleo de neem',
    ],
    answers: {
      vi: `🐛 **Phòng trừ Rệp sáp & Bọ trĩ bằng phương pháp hữu cơ sinh học:**
- **Triệu chứng:** Xuất hiện lớp phấn trắng mịn như bông gòn bám kẽ lá, hoặc đọt non bị xoăn tít, lá mất màu diệp lục.
- **Công thức sinh học tự nhiên (Hiệu quả 95%):**
  1. **Dầu Neem nguyên chất:** Pha 5ml dầu neem + 3ml nước rửa chén hữu cơ vào 1 lít nước ấm. Lắc thật mạnh cho nhũ hóa rồi phun ướt đều 2 mặt lá.
  2. **Dung dịch Gừng - Tỏi - Ớt ngâm rượu:** Pha 10ml vào 1 lít nước, phun định kỳ 5 ngày/lần vào lúc xế chiều mát mẻ.
  3. Cắt tỉa thông thoáng cành tán để ánh nắng xuyên qua triệt tiêu môi trường trú ẩn của kiến và rệp.`,
      en: `🐛 **Organic Control for Mealybugs & Thrips:**
- **Symptoms:** White cottony deposits in leaf armpits, curled deformed new shoots, sticky honeydew attracting black sooty mold.
- **Safe Organic Solution:**
  1. **Pure Cold-Pressed Neem Oil:** Emulsify 5ml Neem oil + 3ml mild dish soap into 1 liter of warm water. Shake vigorously and spray thoroughly underneath leaves.
  2. **Garlic-Chili-Ginger Extract:** 10ml per 1 liter water, applied every 5 days in early morning or late afternoon.
  3. Wipe heavy infestations manually with a cotton swab soaked in 70% rubbing alcohol.`,
      zh: `🐛 **蚧壳虫、红蜘蛛与蓟马的生物有机防治法：**
- **受害症状：** 叶腋处有白色棉絮状蜡质粉末，新嫩梢皱缩扭曲，叶面发粘分泌蜜露并引发煤污病。
- **天然高效配方（安全无残留）：**
  1. **纯印楝素乳液：** 取5毫升印楝油加入3毫升洗洁精，注入1升温水中用力摇晃乳化，全株喷洒，重点覆盖叶片背面。
  2. **大蒜辣椒生物浸出液：** 10毫升兑水1升，傍晚阴凉时每5-7天喷洒一次。
  3. 虫量较少时，直接使用棉签蘸取75%医用酒精点涂虫体，可迅速溶解其蜡质保护外壳。`,
      km: `🐛 **វិធីកម្ចាត់សត្វល្អិត និងចៃសលើស្លឹកឈើតាមបែបធម្មជាតិ៖**
- **រោគសញ្ញា៖** មានម្សៅសៗដូចកប្បាសនៅក្រោមស្លឹក ស្លឹកក្តាញ់រួញ និងឡើងផ្សិតខ្មៅ។
- **រូបមន្តធម្មជាតិ៖**
  1. **ប្រេង Neem:** ៥ មីលីលីត្រ + ទឹកសាប៊ូលាងចាន ៣ មីលីលីត្រ លាយជាមួយទឹកក្តៅឧណ្ហៗ ១ លីត្រ។ អ្រងួនឲ្យសព្វ រួចបាញ់លើស្លឹក។
  2. **ទឹកខ្ទឹមស ម្ទេស ខ្ញី ត្រាំស្រា៖** បាញ់រៀងរាល់ ៥ ថ្ងៃម្តងនៅពេលរសៀលត្រជាក់។
  3. បើមានតិចតួច អាចយកសំឡីជ្រលក់អាល់កុលជូតចេញដោយផ្ទាល់។`,
      ja: `🐛 **カイガラムシ・アザミウマの有機バイオ防除：**
- **主な症状：** 葉の付け根に白い綿状の塊が付着する、新芽が縮れて変形する、ベタつく甘露にすす病が発生する。
- **安全な天然防除レシピ：**
  1. **ニームオイル乳剤：** ぬるま湯1Lにニームオイル5ml＋植物性食器用洗剤3mlをよく混ぜ、葉の裏までしっかり散布します。
  2. **ニンニク・唐辛子・ショウガ抽出液：** 水1Lあたり10mlに希釈し、5日おきに夕方の涼しい時間帯に散布します。
  3. 発生が少ない場合は、70%消毒用アルコールを染み込ませた綿棒で直接拭き取ると効果的です。`,
      th: `🐛 **วิธีกำจัดเพลี้ยแป้งและเพลี้ยไฟด้วยวิธีชีวภาพอินทรีย์:**
- **อาการ:** พบคราบผงสีขาวคล้ายปุยฝ้ายตามซอกใบ ยอดอ่อนหงิกงอ และมีราดำตามคราบน้ำหวาน
- **สูตรอินทรีย์ปลอดภัย:**
  1. **น้ำมันสะเดาสกัดเย็น:** ผสมน้ำมันสะเดา 5 มล. + น้ำยาล้างจานสูตรอ่อนโยน 3 มล. ในน้ำอุ่น 1 ลิตร เขย่าให้เข้ากันแล้วฉีดพ่นให้ทั่วโดยเฉพาะใต้ใบ
  2. **สารสกัดขิง-กระเทียม-พริก:** ผสม 10 มล. ต่อน้ำ 1 ลิตร ฉีดพ่นทุก 5 วันในช่วงเย็นแดดร่ม
  3. ตัดแต่งกิ่งให้โปร่งแสงส่องถึง และเช็ดเพลี้ยด้วยสำลีชุบแอลกอฮอล์ 70% หากพบเฉพาะจุด`,
      ms: `🐛 **Kawalan Organik Koya Putih & Thrips:**
- **Simptom:** Tompokan putih berkapas di celah daun, pucuk muda kerinting, dan kulat hitam akibat embun madu.
- **Penyelesaian Organik Selamat:**
  1. **Minyak Neem Asli:** Campurkan 5ml minyak Neem + 3ml sabun pencuci lembut ke dalam 1 liter air suam. Goncang kuat dan sembur hingga bahagian bawah daun.
  2. **Ekstrak Bawang Putih-Cili-Halia:** 10ml per 1 liter air, disembur setiap 5 hari pada lewat petang.
  3. Lap bahagian yang diserang teruk menggunakan kapas yang dicelup alkohol 70%.`,
      id: `🐛 **Pengendalian Organik Kutu Putih & Thrips:**
- **Gejala:** Lapisan putih seperti kapas di ketiak daun, pucuk muda keriting, dan embun madu yang memicu jamur jelaga hitam.
- **Solusi Organik Aman:**
  1. **Minyak Nimba (Neem Oil):** Campurkan 5 ml minyak mimba + 3 ml sabun cair lembut ke dalam 1 liter air hangat. Kocok rata dan semprotkan ke seluruh bagian bawah daun.
  2. **Ekstrak Bawang Putih-Cabai-Jahe:** Larutkan 10 ml dalam 1 liter air, semprotkan setiap 5 hari sekali pada sore hari.
  3. Pangkas cabang yang terlalu rimbun agar sirkulasi udara dan sinar matahari tetap baik.`,
      hi: `🐛 **मिलीबग और थ्रिप्स का जैविक नियंत्रण:**
- **लक्षण:** पत्तियों के जोड़ों पर सफेद रुई जैसा जमाव, नई कोपलों का मुड़ना और चिपचिपे रस से काली फफूंद लगना।
- **सुरक्षित जैविक उपाय:**
  1. **शुद्ध नीम का तेल:** 1 लीटर गुनगुने पानी में 5 मिली नीम का तेल + 3 मिली हल्का तरल साबुन अच्छी तरह मिलाकर पत्तियों के नीचे छिड़कें।
  2. **लहसुन-मिर्च-अदरक का अर्क:** 1 लीटर पानी में 10 मिली मिलाकर हर 5 दिन में शाम के समय छिड़काव करें।
  3. कम प्रकोप होने पर 70% रबिंग अल्कोहल में भीगी रुई से कीड़ों को साफ करें।`,
      pt: `🐛 **Controle Orgânico de Cochonilhas e Tripes:**
- **Sintomas:** Pontos brancos parecidos com algodão nas axilas das folhas, brotos novos retorcidos e fumagina preta.
- **Solução Orgânica Segura:**
  1. **Óleo de Neem Puro:** Emulsione 5 ml de óleo de Neem + 3 ml de detergente neutro em 1 litro de água morna. Agite bem e pulverize embaixo das folhas.
  2. **Extrato de Alho, Pimenta e Gengibre:** Dilua 10 ml por litro de água e aplique a cada 5 dias no fim da tarde.
  3. Remova focos iniciais manualmente com algodão umedecido em álcool 70% e pode ramos muito fechados.`
    }
  },
  {
    category: 'water',
    keywords: [
      'tưới nước', 'watering', 'lượng nước', 'độ ẩm', '浇水', 'ស្រោចទឹក', '水やり', '灌水',
      'รดน้ำ', 'ความชื้น', 'siram', 'penyiraman', 'सिंचाई', 'पानी', 'rega', 'regar', 'umidade',
    ],
    answers: {
      vi: `💧 **Nguyên tắc tưới nước chuẩn khoa học cho cây:**
1. **Kiểm tra độ ẩm đất trước khi tưới (Nguyên tắc 2 đốt ngón tay):** Cắm ngón tay trỏ sâu 3-5cm vào đất; nếu rút lên thấy đất còn ẩm mát dính tay thì KHÔNG tưới.
2. **Thời điểm tưới tốt nhất:**
   - Sáng sớm (6h - 8h): Cây hấp thu nước tốt nhất để chuẩn bị quang hợp cả ngày.
   - Chiều mát (16h30 - 18h): Chỉ tưới gốc, tránh đọng nước trên lá ban đêm để ngừa nấm bệnh.
   - Tuyệt đối không tưới lúc giữa trưa nắng gắt (gây sốc nhiệt và cháy lá).
3. **Kỹ thuật tưới:** Tưới chậm và sâu quanh mép chậu đến khi thấy nước rỉ nhẹ dưới đáy chậu.`,
      en: `💧 **Scientific Watering Rules for Plants:**
1. **The 2-Knuckle Finger Test:** Insert your finger 3-5cm into the soil. If it feels cool and soil clings to your skin, hold off watering!
2. **Optimal Timing:**
   - Early morning (6:00 - 8:00 AM): Best time for root uptake before daytime photosynthesis.
   - Late afternoon (4:30 - 6:00 PM): Water root zone only. Keep foliage dry overnight to prevent mildew.
   - Never water in scorching midday sun (causes root shock and leaf scald).
3. **Method:** Water deeply and slowly around the root perimeter until light runoff appears from the bottom drainage holes.`,
      zh: `💧 **科学浇水三大黄金法则：**
1. **手指测墒法：** 将手指插入盆土3-5厘米处；若感觉潮凉并粘带泥土，坚决不浇！待微干松散时再浇。
2. **最佳浇水时机：**
   - 清晨（6:00-8:00）：植物开始一天的蒸腾与光合作用，水分吸收最高效。
   - 傍晚（16:30-18:00）：只浇根部，避免叶面夜间残留水珠导致灰霉病。
   - 严禁正午烈日暴晒时浇冷水，否则温差骤变会造成“炸根”和落蕾落叶。
3. **原则：** 遵循“不干不浇，浇则浇透”，沿花盆边缘缓慢浇注，直到盆底孔微微渗水即可。`,
      km: `💧 **ក្បួនស្រោចទឹកដំណាំតាមក្បួនបច្ចេកទេស៖**
1. **ស្ទង់សំណើមដី៖** យកម្រាមដៃស៊កចូលដីជម្រៅ ៣-៥ សង់ទីម៉ែត្រ។ បើដីនៅសើម មិនបាច់ស្រោចទេ។
2. **ពេលវេលាល្អបំផុត៖**
   - ពេលព្រឹកព្រលឹម (៦:០០ - ៨:០០ ព្រឹក)៖ រុក្ខជាតិស្រោបយកទឹកបានល្អបំផុត។
   - ពេលរសៀល (៤:៣០ - ៦:០០ ល្ងាច)៖ ស្រោចតែគល់ដី កុំឲ្យសើមស្លឹកពេលយប់ព្រោះងាយកើតផ្សិត។
   - ហាមស្រោចទឹកពេលថ្ងៃត្រង់ក្តៅខ្លាំង។
3. **វិធីស្រោច៖** ស្រោចយឺតៗជុំវិញគល់រហូតដល់ជ្រាបទឹកដល់បាតផើង។`,
      ja: `💧 **科学的な水やりの3原則：**
1. **指差し水分チェック：** 土の表面から3〜5cm下に指を入れ、ひんやり湿っている場合はまだ水やり不要です。
2. **最適な時間帯：**
   - 早朝（6:00〜8:00）：日中の光合成に向けて根が最も効率よく吸水できるベストタイムです。
   - 夕方（16:30〜18:00）：株元のみに与え、夜間に葉が濡れたままにならないよう注意します。
   - 真夏の直射日光が強い日中は温度ショックや葉焼けの原因となるため厳禁です。
3. **与え方：** 鉢の縁に沿ってゆっくりと、鉢底から軽く水が流れ出るまでたっぷり与えます。`,
      th: `💧 **หลักการรดน้ำต้นไม้อย่างถูกหลักวิชาการ:**
1. **ทดสอบความชื้นดินก่อนรดน้ำ:** ใช้นิ้วจิ้มลงดินลึก 3-5 ซม. หากรู้สึกเย็นชื้นและมีดินติดนิ้ว แสดงว่ายังไม่จำเป็นต้องรดน้ำ
2. **ช่วงเวลาที่ดีที่สุด:**
   - เช้าตรู่ (06:00 - 08:00 น.): รากดูดซึมน้ำได้ดีที่สุดก่อนเริ่มสังเคราะห์แสง
   - ช่วงเย็น (16:30 - 18:00 น.): รดเฉพาะโคนต้น หลีกเลี่ยงให้น้ำค้างบนใบข้ามคืนเพื่อป้องกันเชื้อรา
   - ห้ามรดน้ำตอนแดดจัดช่วงเที่ยง เพราะจะทำให้รากช็อกและใบไหม้ได้
3. **วิธีรดน้ำ:** รดช้าๆ ให้ทั่วรอบโคนจนน้ำซึมลงก้นกระถางเล็กน้อย`,
      ms: `💧 **Peraturan Siraman Tumbuhan Secara Saintifik:**
1. **Ujian Jari 3-5cm:** Masukkan jari sedalam 3-5cm ke dalam tanah. Jika masih sejuk dan lembap, tangguhkan siraman!
2. **Waktu Terbaik:**
   - Awal pagi (6:00 - 8:00 pagi): Waktu terbaik untuk penyerapan akar sebelum fotosintesis harian.
   - Lewat petang (4:30 - 6:00 petang): Siram di zon akar sahaja agar daun kering semalaman bagi mengelakkan kulat.
   - Elakkan menyiram ketika terik tengah hari kerana menyebabkan kejutan suhu akar.
3. **Teknik:** Siram perlahan-lahan dan sekata di sekeliling pangkal sehingga air mula menitis dari lubang saliran.`,
      id: `💧 **Prinsip Penyiraman Tanaman Secara Ilmiah:**
1. **Cek Kelembapan dengan Jari:** Masukkan jari sedalam 3-5 cm ke dalam tanah. Jika terasa lembap dan menempel, tunda penyiraman!
2. **Waktu Penyiraman Terbaik:**
   - Pagi hari (06:00 - 08:00): Penyerapan air oleh akar paling optimal menjelang fotosintesis.
   - Sore hari (16:30 - 18:00): Siram area akar saja agar daun tidak basah semalaman dan terhindar dari jamur.
   - Hindari menyiram saat matahari terik siang hari karena berisiko membakar daun.
3. **Teknik:** Siram perlahan dan merata di sekeliling pot hingga sedikit air keluar dari lubang bawah.`,
      hi: `💧 **पौधों की वैज्ञानिक सिंचाई के नियम:**
1. **मिट्टी की नमी जांच (उंगली परीक्षण):** मिट्टी में 3-5 सेमी गहरी उंगली डालें। यदि मिट्टी ठंडी और नम लगे, तो अभी पानी न दें।
2. **सिंचाई का सर्वोत्तम समय:**
   - सुबह जल्दी (6:00 - 8:00 बजे): दिन भर के प्रकाश संश्लेषण के लिए जड़ों द्वारा पानी सोखने का सबसे अच्छा समय।
   - शाम को (4:30 - 6:00 बजे): केवल जड़ों के पास पानी दें; रात में पत्तियों को सूखा रखें ताकि फफूंद न लगे।
   - तेज दोपहरी की धूप में कभी पानी न दें।
3. **तरीका:** गमले के किनारे चारों ओर धीरे-धीरे तब तक पानी दें जब तक नीचे से हल्का पानी न निकलने लगे।`,
      pt: `💧 **Regras Científicas para Regar Plantas:**
1. **Teste do Dedo (3-5 cm):** Afunde o dedo no solo; se sentir umidade fresca e a terra grudar na pele, aguarde para regar.
2. **Melhores Horários:**
   - Início da manhã (6h - 8h): Melhor absorção pelas raízes antes da fotossíntese intensa.
   - Fim da tarde (16h30 - 18h): Regue apenas o solo próximo à raiz para evitar fungos noturnos nas folhas.
   - Nunca regue sob sol forte do meio-dia para evitar choque térmico e queimaduras.
3. **Método:** Regue devagar ao redor da borda do vaso até escorrer levemente pelos furos de drenagem.`
    }
  },
  {
    category: 'fertilizer',
    keywords: [
      'bón phân', 'npk', 'fertilizer', 'dinh dưỡng', 'đất trồng', '施肥', 'ជីជាតិ', '肥料', '追肥',
      'ใส่ปุ๋ย', 'ปุ๋ย', 'baja', 'pupuk', 'nutrisi', 'उर्वरक', 'पोषण', 'adubar', 'adubo', 'fertilizante',
    ],
    answers: {
      vi: `🌱 **Cẩm nang bón phân cân đối cho cây phát triển vượt trội:**
1. **Nguyên tắc vàng:** "Ăn ít no lâu" - Bón phân loãng định kỳ tốt hơn bón đặc một lần.
2. **Giai đoạn phát triển:**
   - **Cây con, đâm chồi:** Cần Đạm (N) cao -> Phân trùn quế, đạm cá hữu cơ ủ men vi sinh.
   - **Phân hóa mầm hoa:** Cần Lân (P) cao -> Bột xương, super lân, phân dơi.
   - **Nuôi quả, củ:** Cần Kali (K) cao -> Dịch chuối ủ vi sinh, tro trấu hun, Kali hữu cơ.
3. **Lưu ý an toàn:** Tưới ẩm đất trước khi bón phân để rễ không bị cháy xót do nồng độ muối khoáng cao.`,
      en: `🌱 **Balanced Plant Nutrition & Fertilization Guide:**
1. **Golden Rule:** "Weakly, weekly" — frequent mild feedings are safer and more effective than heavy single doses.
2. **Growth Stages:**
   - **Foliage & Growth:** High Nitrogen (N) -> Vermicompost, fermented fish amino acids.
   - **Flower Bud Formation:** High Phosphorus (P) -> Bone meal, rock phosphate, bat guano.
   - **Fruit & Root Development:** High Potassium (K) -> Fermented banana peel tea, wood ash.
3. **Safety Tip:** Always moisten the soil with plain water before applying fertilizer to prevent salt-induced root burn.`,
      zh: `🌱 **植物科学施肥与营养配比秘诀：**
1. **黄金铁律：** “薄肥勤施，宁淡勿浓” —— 少量多次补充最安全，过浓易造成烧根烧叶。
2. **生长阶段精准供肥：**
   - **幼苗生长期（长枝发叶）：** 偏重氮肥（N）-> 蚯蚓粪、发酵鱼蛋白菌肥。
   - **花芽分化期（促花保蕾）：** 偏重磷肥（P）-> 骨粉、磷酸二氢钾稀释1000倍叶面喷施。
   - **坐果膨大期（壮果增甜）：** 偏重钾肥（K）-> 发酵香蕉皮水、草木灰浸出液。
3. **防护要点：** 施肥前一天应浇透水，严禁在干燥土壤中施入未经发酵的生肥。`,
      km: `🌱 **វិធីដាក់ជីឲ្យដំណាំលូតលាស់ល្អ៖**
1. **គោលការណ៍សំខាន់៖** ដាក់ជីតិចៗតែញឹកញាប់ ល្អជាងដាក់ជីច្រើនតែម្តងដែលនាំឲ្យរលាកឫស។
2. **តាមដំណាក់កាល៖**
   - **ពេលលូតលាស់ដើមនិងស្លឹក៖** ត្រូវការជីអាសូត (N) -> ជីកំប៉ុស ជីជន្លេន ជីត្រី។
   - **ពេលចេញផ្កា៖** ត្រូវការជីផូស្វ័រ (P) -> ម្សៅឆ្អឹង ជីអាចម៍ប្រចៀវ។
   - **ពេលចិញ្ចឹមផ្លែ៖** ត្រូវការជីប៉ូតាស្យូម (K) -> ទឹកត្រាំសម្បកចេក ផេះអង្កាម។
3. **ចំណាំ៖** ត្រូវស្រោចទឹកដីឲ្យសើមសិនមុនពេលដាក់ជី។`,
      ja: `🌱 **生育ステージ別・バランス施肥ガイド：**
1. **基本原則：** 「薄めの液肥をこまめに」が安全で効果的。一度に濃い肥料を与えると肥料焼けを起こします。
2. **時期別の栄養素：**
   - **育苗・葉の成長期：** 窒素(N)重視 → ミミズ堆肥、発酵魚アミノ酸液肥。
   - **花芽分化・開花期：** リン酸(P)重視 → 骨粉、バットグアノ、リンカリ肥料。
   - **結実・根菜肥大期：** カリ(K)重視 → バナナの皮発酵液、草木灰、有機カリ。
3. **注意点：** 施肥の前には必ず土を水で湿らせ、根の浸透圧ストレスを防ぎましょう。`,
      th: `🌱 **คู่มือการใส่ปุ๋ยที่สมดุลตามระยะการเติบโต:**
1. **กฎทอง:** "ใส่น้อยๆ แต่บ่อยครั้ง" — ให้ปุ๋ยเจือจางสม่ำเสมอปลอดภัยและได้ผลดีกว่าใส่เข้มข้นครั้งเดียว
2. **ธาตุอาหารตามระยะพืช:**
   - **ระยะต้นอ่อนและแตกใบ:** เน้นไนโตรเจน (N) -> ปุ๋ยมูลไส้เดือน น้ำหมักปลาชีวภาพ
   - **ระยะสร้างตาดอก:** เน้นฟอสฟอรัส (P) -> กระดูกป่น หินฟอสเฟต มูลค้างคาว
   - **ระยะติดผลและขยายหัว:** เน้นโพแทสเซียม (K) -> น้ำหมักเปลือกกล้วย ขี้เถ้าแกลบ
3. **ข้อควรระวัง:** รดน้ำให้ดินชุ่มก่อนใส่ปุ๋ยทุกครั้งเพื่อป้องกันอาการรากไหม้จากความเค็ม`,
      ms: `🌱 **Panduan Pembajaan Seimbang Mengikut Fasa Tanaman:**
1. **Prinsip Utama:** Beri baja secara cair tetapi kerap berbanding dos pekat sekaligus untuk mengelakkan akar terbakar.
2. **Mengikut Peringkat:**
   - **Pertumbuhan Daun:** Tinggi Nitrogen (N) -> Kompos cacing, baja ikan organik.
   - **Pembentukan Bunga:** Tinggi Fosforus (P) -> Serbuk tulang, guano kelawar, baja fosfat.
   - **Pembesaran Buah & Ubi:** Tinggi Kalium (K) -> Air peraman kulit pisang, abu kayu.
3. **Tip Keselamatan:** Basahkan tanah terlebih dahulu sebelum membaja.`,
      id: `🌱 **Panduan Pemupukan Seimbang untuk Pertumbuhan Optimal:**
1. **Aturan Emas:** Berikan pupuk dosis ringan secara rutin daripada dosis tinggi sekaligus agar akar tidak terbakar.
2. **Tahapan Pertumbuhan:**
   - **Fase Vegetatif (Daun & Tunas):** Tinggi Nitrogen (N) -> Pupuk kascing, asam amino ikan fermentasi.
   - **Fase Pembungaan:** Tinggi Fosfor (P) -> Tepung tulang, guano kelelawar, fosfat alam.
   - **Fase Pembuahan & Umbi:** Tinggi Kalium (K) -> Pupuk cair kulit pisang fermentasi, abu sekam.
3. **Tips Aman:** Selalu basahi tanah dengan air biasa sebelum pemupukan.`,
      hi: `🌱 **संतुलित उर्वरक और पोषण मार्गदर्शिका:**
1. **मुख्य नियम:** एक साथ भारी खुराक देने के बजाय हल्की मात्रा में नियमित खाद देना अधिक सुरक्षित और प्रभावी है।
2. **विकास के चरण:**
   - **पत्तियों और तने के विकास हेतु:** उच्च नाइट्रोजन (N) -> केंचुआ खाद (वर्मीकम्पोस्ट), जैविक मछली अमीनो।
   - **फूल और कली आने हेतु:** उच्च फॉस्फोरस (P) -> बोन मील, रॉक फॉस्फेट।
   - **फल और जड़ विकास हेतु:** उच्च पोटैशियम (K) -> केले के छिलके की तरल खाद, लकड़ी की राख।
3. **सावधानी:** खाद डालने से पहले मिट्टी को सादे पानी से हल्का नम जरूर करें ताकि जड़ें न जलें।`,
      pt: `🌱 **Guia de Adubação Equilibrada por Estágio:**
1. **Regra de Ouro:** Aplique adubos suaves com frequência em vez de doses concentradas de uma só vez.
2. **Nutrientes por Fase:**
   - **Folhagem e Brotação:** Alto Nitrogênio (N) -> Húmus de minhoca, biofertilizante de peixe.
   - **Floração e Botões:** Alto Fósforo (P) -> Farinha de osso, fosfato natural.
   - **Frutificação e Raízes:** Alto Potássio (K) -> Chá fermentado de casca de banana, cinzas de madeira.
3. **Segurança:** Regue o solo antes de adubar para evitar queimadura salina nas raízes.`
    }
  },
  {
    category: 'fruit',
    keywords: [
      'sầu riêng', 'durian', 'cà chua', 'tomato', 'cây ăn trái', '榴莲', '番茄', 'ផ្លែទុរេន', 'トマト', '果樹',
      'ทุเรียน', 'มะเขือเทศ', 'ไม้ผล', 'buah', 'tomat', 'durian', 'टमाटर', 'फल', 'tomate', 'frutíferas',
    ],
    answers: {
      vi: `🍈 **Kỹ thuật chăm sóc Cây Ăn Trái & Cà chua sai trĩu quả:**
1. **Cà chua trong chậu:**
   - Vặt tỉa chồi nách (nhánh phụ) chỉ giữ lại 1-2 thân chính để dinh dưỡng dồn nuôi chùm quả to.
   - Bổ sung Canxi sữa hoặc vỏ trứng nghiền vào gốc để chống thối đít quả (Blossom End Rot).
2. **Sầu riêng & Cây ăn trái lớn:**
   - Xiết nước làm bông khi cơi đọt bánh tẻ cứng cáp.
   - Phun Canxi-Bo khi nhú hoa để cuống dai, tỷ lệ đậu trái cao và hạn chế rụng sinh lý.
   - Phòng xì mủ thân rễ bằng chế phẩm nấm đối kháng *Chaetomium* hoặc *Trichoderma* quét định kỳ vào gốc.`,
      en: `🍈 **Fruit Trees & Tomato High-Yield Care Guide:**
1. **Container Tomatoes:**
   - Prune suckers to retain 1-2 strong main stems so nutrients flow into flower trusses.
   - Supplement Calcium (crushed eggshells or cal-mag) to prevent Blossom End Rot.
2. **Durian & Orchard Trees:**
   - Controlled water restriction induces uniform flower bud initiation.
   - Apply Foliar Boron-Calcium during bloom to strengthen stems and minimize fruit drop.
   - Prevent phytophthora stem canker by brushing tree trunks with copper or bio-fungicide paste.`,
      zh: `🍈 **果树与盆栽番茄高产养护技术：**
1. **盆栽番茄管理：**
   - 及时打杈（抹去叶腋处侧芽），保留1-2根健壮主干，集中养分供给花序。
   - 根部追施钙质（熟石灰粉、蛋壳粉或螯合钙），彻底预防脐腐病（果实底部黑腐）。
2. **榴莲与南方热带果树：**
   - 适度控水“逼花”，当花蕾长至2-3厘米时再恢复少量给水。
   - 开花期叶面喷施硼钙叶面肥，强化果柄韧性，大幅减少生理性落果。
   - 树干基部刷白涂剂或木霉菌膏剂，防止疫霉菌引起的流胶病。`,
      km: `🍈 **បច្ចេកទេសថែទាំទុរេន និងប៉េងប៉ោះឲ្យផ្លែច្រើន៖**
1. **ដំណាំប៉េងប៉ោះ៖**
   - កាត់ខ្នែងតូចៗចោល ទុកតែដើមមេ ១-២ ដើម្បីឲ្យផ្លែធំល្អ។
   - បន្ថែមកាល់ស្យូម (សម្បកពងមាន់កិនម៉ត់) ដើម្បីការពារកុំឲ្យផ្លែស្អុយគូទ។
2. **ដំណាំទុរេន៖**
   - ផ្អាកទឹកដើម្បីជំរុញឲ្យចេញផ្កា។
   - បាញ់ជីបំប៉នកាល់ស្យូម-បូរ៉ុន ពេលចេញផ្កា ដើម្បីឲ្យទងផ្កាមាំ មិនជ្រុះក្តឹប។
   - លាបថ្នាំផ្សិតលើគល់ដើមដើម្បីការពារជំងឺស្អុយដើមនិងហៀរជ័រ។`,
      ja: `🍈 **果樹・プランタートマトの多収穫ケア：**
1. **プランタートマト：**
   - わき芽をこまめに摘み取り、主枝1〜2本仕立てにすることで果実へ栄養を集中させます。
   - 尻腐れ病を防ぐため、卵の殻の粉末やカルシウム資材を補ってください。
2. **果樹類の管理：**
   - 花芽形成期に適度な水分コントロールを行い、開花を揃えます。
   - 開花期にホウ素・カルシウムの葉面散布を行うと着果率が向上し、生理落果を抑えられます。
   - 株元にトリコデルマ菌などのバイオ資材を施し、疫病による樹脂病を予防しましょう。`,
      th: `🍈 **เทคนิคดูแลไม้ผลและมะเขือเทศให้ติดผลดก:**
1. **มะเขือเทศในกระถาง:**
   - เด็ดแขนงข้างออก เหลือลำต้นหลัก 1-2 ต้นเพื่อให้สารอาหารไปเลี้ยงช่อผลได้เต็มที่
   - เสริมแคลเซียม (เปลือกไข่บดหรือแคลเซียมโบรอน) เพื่อป้องกันอาการก้นผลเน่า
2. **ทุเรียนและไม้ผลยืนต้น:**
   - งดน้ำอย่างควบคุมเมื่อใบชุดสุดท้ายแก่เต็มที่เพื่อกระตุ้นตาดอกอย่างสม่ำเสมอ
   - พ่นแคลเซียม-โบรอนช่วงออกดอกช่วยให้ขั้วเหนียว ติดผลสูง และลดการหลุดร่วง
   - ทาโคนต้นด้วยเชื้อราไตรโคเดอร์มา (*Trichoderma*) เพื่อป้องกันโรครากเน่าโคนเน่าไฟทอปธอรา`,
      ms: `🍈 **Panduan Penjagaan Pokok Buah & Tomato Hasil Tinggi:**
1. **Tomato dalam Pasu:**
   - Buang tunas ketiak dan kekalkan 1-2 batang utama supaya nutrien tertumpu kepada buah.
   - Tambah kalsium (serbuk kulit telur atau Cal-Mag) untuk mengelakkan reput hujung buah.
2. **Durian & Pokok Buah:**
   - Kawalan pengurangan air sementara merangsang pengeluaran bunga sekata.
   - Sembur baja foliar Kalsium-Boron semasa berbunga bagi menguatkan tangkai dan mengurangkan keguguran putik.
   - Sapu pangkal batang dengan pes bio-kulat *Trichoderma* untuk mencegah kanser batang.`,
      id: `🍈 **Panduan Perawatan Tanaman Buah & Tomat Berbuah Lebat:**
1. **Tomat dalam Pot:**
   - Pangkas tunas air dan sisakan 1-2 batang utama agar nutrisi fokus ke dompolan buah.
   - Tambahkan kalsium (tepung cangkang telur atau Cal-Mag) untuk mencegah busuk pantat buah.
2. **Durian & Pohon Buah:**
   - Lakukan stres air terkendali saat daun tua serempak untuk merangsang pembungaan.
   - Semprotkan pupuk daun Kalsium-Boron saat mekar agar tangkai kuat dan mengurangi kerontokan.
   - Oleskan pasta hayati *Trichoderma* pada pangkal batang untuk mencegah kanker batang.`,
      hi: `🍈 **फलों के पेड़ों और टमाटर की अधिक पैदावार के उपाय:**
1. **गमले में टमाटर:**
   - बगल की अतिरिक्त टहनियों (सकर्स) को हटाएं और 1-2 मुख्य तने रखें ताकि पोषण फलों को मिले।
   - फल के निचले सिरे के सड़ने (Blossom End Rot) को रोकने के लिए अंडे के छिलके का चूरा या कैल्शियम दें।
2. **आम, अमरूद और बागवानी वृक्ष:**
   - फूल आने के समय बोरॉन-कैल्शियम का छिड़काव करें ताकि फूल और छोटे फल न झड़ें।
   - तने के आधार पर *ट्राइकोडर्मा* जैविक पेस्ट लगाकर गममोसिस/तना सड़न से बचाव करें।`,
      pt: `🍈 **Guia de Alta Produtividade para Frutíferas e Tomates:**
1. **Tomates em Vaso:**
   - Retire os brotos laterais (ladrões) mantendo 1 a 2 hastes principais para concentrar nutrientes nos cachos.
   - Suplemente Cálcio (casca de ovo triturada ou Cal-Mag) para evitar podridão apical.
2. **Árvores Frutíferas:**
   - Faça controle hídrico leve antes da florada para estimular botões florais uniformes.
   - Aplique adubo foliar de Cálcio e Boro na floração para aumentar o pegamento dos frutos.
   - Proteja o colo do tronco com pasta biológica de *Trichoderma* contra gomose.`
    }
  }
];

export function findOfflineAgriculturalAnswer(query: string, lang: Language): string {
  const normalized = query.toLowerCase();

  for (const item of OFFLINE_AGRICULTURAL_QA) {
    if (item.keywords.some(k => normalized.includes(k.toLowerCase()))) {
      return item.answers[lang] || item.answers.en || item.answers.vi;
    }
  }

  // Generic fallback if not directly matched in offline Q&A
  const genericAnswers: Record<Language, string> = {
    vi: `🌿 **Lời khuyên từ Bác sĩ Cây trồng AI (Chế độ Ngoại tuyến):**
- **Độ ẩm đất:** Hãy kiểm tra độ ẩm đất quanh vùng rễ (sâu 3-5cm) trước khi tưới. Đất ẩm mát thì chưa cần thêm nước.
- **Ánh sáng:** Đảm bảo cây nhận đủ 4-6 tiếng ánh sáng gián tiếp hoặc nắng sáng dịu mỗi ngày.
- **Sâu bệnh:** Nếu thấy lá có đốm nấm hoặc rệp, hãy ngắt bỏ lá bệnh cách ly, sau đó phun dung dịch dầu neem (5ml/lít) hoặc nước tỏi ớt vào buổi chiều mát.
- **Tra cứu thêm:** Mời bạn vào mục **"Bắt Bệnh Cây"** hoặc **"Thư Viện & Video"** trên thanh menu để xem hướng dẫn chi tiết đã được lưu trữ sẵn trong máy!`,
    en: `🌿 **Dr. Green AI Advice (Offline Knowledge Base):**
- **Soil Moisture:** Check 3-5cm beneath topsoil before watering. If cool and damp, postpone watering.
- **Sunlight:** Ensure 4-6 hours of appropriate light depending on species.
- **Pests & Fungi:** Isolate affected foliage immediately and spray organic Neem oil solution (5ml/liter) in the evening.
- **More Guides:** Open the **"Disease Clinic"** or **"Library & Video"** tab to access complete offline diagnostic guides cached locally!`,
    zh: `🌿 **绿色植保AI医生建议（本地离线知识库）：**
- **土壤水分：** 浇水前务必测定表土下3-5厘米湿度，潮润微凉则无需浇水。
- **光照通风：** 保证良好的通风环境，根据植物习性给予充足散射光或清晨柔光。
- **病虫处理：** 发现少量病叶应立即剪除隔离，傍晚喷施5ml/升印楝油或生物杀菌剂。
- **离线查阅：** 您可直接前往**“病虫害诊断”**或**“知识库与视频”**标签页，查阅已完整保存在设备中的离线资料！`,
    km: `🌿 **ដំបូន្មានពីគ្រូពេទ្យរុក្ខជាតិ AI (របៀបក្រៅបណ្តាញ):**
- **សំណើមដី៖** ពិនិត្យដីជម្រៅ ៣-៥ សង់ទីម៉ែត្រមុននឹងស្រោចទឹក។
- **ពន្លឺថ្ងៃ៖** ដាក់ដំណាំនៅកន្លែងដែលមានពន្លឺថ្ងៃគ្រប់គ្រាន់ និងមានខ្យល់ចេញចូលល្អ។
- **សត្វល្អិត៖** កាត់ស្លឹកដែលមានជំងឺចោល រួចបាញ់ថ្នាំប្រេង Neem (៥ មីលីលីត្រ/លីត្រ) នៅពេលល្ងាច។
- **ស្វែងរកបន្ថែម៖** សូមចូលទៅកាន់ផ្ទាំង **"ពិនិត្យជំងឺរុក្ខជាតិ"** ឬ **"បណ្ណាល័យ"** ដើម្បីមើលឯកសារដែលបានរក្សាទុកក្នុងទូរស័ព្ទ!`,
    ja: `🌿 **植物ドクターAIからのアドバイス（オフライン知識ベース）：**
- **土壌水分：** 水やりの前に表土3〜5cm下の湿り気を確認し、湿っていれば控えましょう。
- **日照と風通し：** 品種に合わせて毎日4〜6時間の柔らかな日光と良好な通風を確保してください。
- **病害虫対策：** 病斑のある葉は早めに取り除き、夕方にニームオイル希釈液（5ml/L）を散布します。
- **詳細ガイド：** メニューの**「病害虫クリニック」**や**「栽培ガイド・動画」**から端末にキャッシュされた完全版ガイドを閲覧できます！`,
    th: `🌿 **คำแนะนำจาก Dr. Green AI (คลังความรู้ออฟไลน์):**
- **ความชื้นดิน:** ตรวจความชื้นลึกลงไป 3-5 ซม. ก่อนรดน้ำ หากดินยังชื้นเย็นอยู่ให้เลื่อนการรดน้ำออกไปก่อน
- **แสงแดดและการถ่ายเท:** จัดให้พืชได้รับแสงเหมาะสมวันละ 4-6 ชั่วโมงและมีลมถ่ายเทสะดวก
- **โรคและแมลง:** เด็ดใบที่ติดเชื้อแยกออกทันที แล้วพ่นน้ำมันสะเดา (5 มล./น้ำ 1 ลิตร) ในช่วงเย็น
- **คู่มือเพิ่มเติม:** เปิดแท็บ **"คลินิกโรคพืช"** หรือ **"คลังความรู้และวิดีโอ"** เพื่อดูคู่มือที่บันทึกไว้ในเครื่องแบบออฟไลน์!`,
    ms: `🌿 **Nasihat Dr. Green AI (Pangkalan Pengetahuan Luar Talian):**
- **Kelembapan Tanah:** Periksa 3-5cm di bawah permukaan tanah sebelum menyiram. Jika masih lembap dan sejuk, tangguhkan siraman.
- **Cahaya Matahari:** Pastikan tanaman mendapat 4-6 jam cahaya sesuai mengikut spesies.
- **Perosak & Kulat:** Asingkan daun yang berpenyakit segera dan sembur larutan minyak Neem organik (5ml/liter) pada waktu petang.
- **Panduan Lanjut:** Buka tab **"Klinik Penyakit"** atau **"Pustaka & Video"** untuk melihat panduan luar talian penuh!`,
    id: `🌿 **Saran Dr. Green AI (Basis Pengetahuan Offline):**
- **Kelembapan Tanah:** Periksa kedalaman 3-5 cm sebelum menyiram. Jika masih lembap dan sejuk, tunda penyiraman.
- **Cahaya Matahari:** Pastikan tanaman mendapat 4-6 jam cahaya yang sesuai serta sirkulasi udara baik.
- **Hama & Jamur:** Pangkas dan jauhkan daun yang sakit, lalu semprotkan larutan minyak nimba organik (5 ml/liter) pada sore hari.
- **Panduan Lengkap:** Buka tab **"Klinik Penyakit"** atau **"Pustaka & Video"** untuk membaca panduan lengkap secara offline!`,
    hi: `🌿 **डॉ. ग्रीन AI सलाह (ऑफलाइन ज्ञानकोश):**
- **मिट्टी की नमी:** पानी देने से पहले ऊपरी मिट्टी के 3-5 सेमी नीचे नमी जांचें। यदि ठंडी और नम हो, तो सिंचाई टाल दें।
- **धूप और हवा:** पौधे की किस्म के अनुसार रोज 4-6 घंटे उचित रोशनी और हवा का प्रवाह सुनिश्चित करें।
- **कीट एवं रोग:** रोगग्रस्त पत्तियों को तुरंत अलग करें और शाम को 5 मिली/लीटर नीम के तेल के घोल का छिड़काव करें।
- **अधिक मार्गदर्शन:** ऑफलाइन सहेजी गई पूरी गाइड देखने के लिए **"रोग क्लिनिक"** या **"पुस्तकालय और वीडियो"** टैब खोलें!`,
    pt: `🌿 **Conselho do Dr. Green AI (Base Offline):**
- **Umidade do Solo:** Verifique de 3 a 5 cm abaixo da superfície antes de regar. Se estiver fresco e úmido, aguarde.
- **Luz Solar:** Garanta de 4 a 6 horas diárias de iluminação adequada e boa ventilação.
- **Pragas e Fungos:** Remova imediatamente folhas doentes e pulverize solução de óleo de Neem (5 ml/litro) ao entardecer.
- **Mais Guias:** Acesse a aba **"Clínica de Doenças"** ou **"Biblioteca & Vídeos"** para consultar guias completos offline!`
  };

  return genericAnswers[lang] || genericAnswers.en || genericAnswers.vi;
}
