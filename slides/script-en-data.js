(() => {
  "use strict";

  const STORAGE_KEY = "prowatch_en_user_scripts_v2";
  const STORAGE_KEY_VI = "prowatch_vi_user_scripts_v1";
  const LANG_KEY = "prowatch_script_lang_v1";
  const FONT_KEY = "prowatch_en_script_font_px_v1";
  const SYNC_STORAGE_KEY = "prowatch_en_slide_sync_v1";
  const CHANNEL_NAME = "prowatch-presenter-sync";

  const SAMPLE_SCRIPTS = [
    {
      slide: 1,
      title: "Cover — ProWatch AI",
      cue: "Smile, look at the teachers, then gesture toward the watch on the right",
      paragraphs: [
        "Good morning, teachers and everyone. I'm **Le Huu Dan**, a student here at **BTEC FPT College International**. Today, I'd like to present my final project: **ProWatch AI, an Edge Device Smartwatch**.",
        "Most health watches today still need the internet and cloud servers to analyze your data. In my project, I wanted to flip that, so I built an **edge device** that runs **TinyML** right on the **XIAO ESP32-S3** chip.",
        "As you can see on the right, this is the real smartwatch I built."
      ]
    },
    {
      slide: 2,
      title: "Agenda",
      cue: "Glance down the 6 sections briefly",
      paragraphs: [
        "Here's a quick look at what I'll cover today. I'll start with why I chose edge AI and my main goals, then show you the watch hardware I built. After that, I'll walk through my TinyML model, activity tracking, and BLE optimization, followed by the mobile app and database. At the end, I'll share my test results and do a short live demo.",
        "And of course, we'll have time for Q&A right after the demo."
      ]
    },
    {
      slide: 3,
      title: "Why Shift to the Edge",
      cue: "Gesture left for the problems, then right for the solution",
      paragraphs: [
        "So why run AI right on the watch instead of the cloud? Looking at the current challenges, commercial health watches are often expensive for everyday users. Meanwhile, traditional cloud-based IoT devices depend on the internet, which adds network delay and interrupts AI analysis when the connection drops, and constantly sending raw health data to external servers isn't great for privacy.",
        "That's why ProWatch AI focuses on three simple things: **offline real-time alerts** wherever you are, **low-cost open hardware**, and **local privacy**, processing everything on the wrist first, and only syncing small, encrypted records.",
        "So those are the problems I wanted to solve."
      ]
    },
    {
      slide: 4,
      title: "Target Audience, Objectives & Purpose",
      cue: "Sweep hand across the 3 cards naturally",
      paragraphs: [
        "I built this project with three groups in mind: older people who need constant heart rate and SpO₂ checks, active users tracking workouts and sleep, and everyday users or makers who just want an affordable, private watch.",
        "To make that happen, I focused on three clear goals: designing a low-power **XIAO ESP32-S3** watch with Bluetooth, integrating **TinyML** on the watch, and pairing it with an easy-to-use mobile app. At the end of the day, my goal is simple: making reliable health alerts accessible to regular people.",
        "With those goals in mind, let me show you the real watch I built."
      ]
    },
    {
      slide: 5,
      title: "Hardware Design",
      cue: "Point to the schematic, then the two real prototype photos",
      paragraphs: [
        "Here's what's inside the watch. The brain is a **Seeed XIAO ESP32-S3**. Over **I²C**, it reads two sensors: the **MAX30102** for heart rate and SpO₂, and the **MPU6050** for motion. It has a **1.54-inch screen**, **3 touch buttons**, and runs on a **Li-Po battery**.",
        "And over on the right are two real photos of my working prototype. It has a clean, eye-catching interface and a small, lightweight design.",
        "Of course, hardware is only half the story. The big question is: how do we actually get an AI model to run on a tiny chip like this?"
      ]
    },
    {
      slide: 6,
      title: "TinyML Pipeline: Data to Firmware",
      cue: "Follow the 5 steps left to right",
      paragraphs: [
        "Here's the **5-step TinyML pipeline** I used to go from raw data to firmware. I start by collecting health data, cleaning it up, and labeling the risk levels, then training and testing the model.",
        "Now, a normal trained model is way too heavy for a microcontroller, so in step four, I **quantize it to INT8** to shrink the size. Finally, I convert it into a **C++ byte array** and flash it directly into the firmware, so **TFLite Micro** can run real-time risk checks right on the wrist.",
        "Let's open the hood and look at the neural network itself."
      ]
    },
    {
      slide: 7,
      title: "Neural Architecture & Edge Inference",
      cue: "Gesture to the network diagram, then the key specs",
      paragraphs: [
        "Looking here, you can see a very simple **neural network** diagram. After cleaning and **Z-score scaling** (`z = (x − μ) / σ`), **6 inputs** (`HR`, `SpO₂`, `Temp`, `Height`, `Weight`, and `BMI`) pass through just two small hidden layers of **8** and **6 neurons**, and a **Sigmoid output** gives the `risk_level`.",
        "Because it's so lightweight, the whole model is only **3,104 Bytes (~3.03 KB)**, fits inside **4 KB of RAM**, runs in **~1.2 ms**, and still hits **99.97% accuracy**.",
        "Even though the accuracy is high, please note that this is only a reference value and it can still be wrong."
      ]
    },
    {
      slide: 8,
      title: "Activity Recognition Algorithm",
      cue: "Point top-to-bottom along the flowchart: Sensor → Filter → Peak check → Walk/Run/Rest → right branch Sleep",
      paragraphs: [
        "First, the watch reads data from the **MPU6050** sensor, and then filters out noise through calculation. Based on that result, it checks for motion peaks to count steps or track rest time. Finally, using step speed and heart rate, it detects the user's current activity.",
        "Now we've got both risk and activity running on the wrist. The next challenge is sending all this data to the phone without draining the battery."
      ]
    },
    {
      slide: 9,
      title: "Protocol Optimization: JSON to Binary",
      cue: "Point to JSON vs Binary, then the 3 wins",
      paragraphs: [
        "Here, I compare sending **JSON** and **Binary** over BLE. A **JSON** string takes about **120 bytes** and splits across multiple packets, while **Binary** takes just **18 bytes** (85% smaller).",
        "So **Binary** clearly has a big advantage here: the whole payload fits into **one single BLE packet** with no splitting delay. Combined with **batch transmission** and **adaptive sampling**, the watch wakes the Bluetooth radio less often and saves a lot of battery."
      ]
    },
    {
      slide: 10,
      title: "Software Ecosystem Architecture",
      cue: "Sweep across the 4 tiers",
      paragraphs: [
        "Here's how the **4 software layers** work together. The **watch** sends live data over **BLE 5.0** to the **React Native** mobile app. Then the app syncs via **REST and WebSocket** to the **Spring Boot** backend for **JWT** authentication and logic, and stores all health history in **Supabase PostgreSQL**."
      ]
    },
    {
      slide: 11,
      title: "Mobile App (1/2)",
      cue: "Point across the 4 screens",
      paragraphs: [
        "Here are the four main screens of the mobile app: **Home**, **Heart**, **Sport**, and **Statistics**. They let users check live heart rate, steps, workouts, and daily health trends at a glance."
      ]
    },
    {
      slide: 12,
      title: "Mobile App (2/2)",
      cue: "Gesture across the 4 Settings screens",
      paragraphs: [
        "And here are the **Settings** screens for managing the watch and personalizing the app. Users can pair Bluetooth, forward call and message alerts, switch languages, adjust text size, and turn on **2FA**."
      ]
    },
    {
      slide: 13,
      title: "Backend & Database (ERD)",
      cue: "Point to the ERD on the left, then the security layers on the right",
      paragraphs: [
        "On the left is my simple **4-table PostgreSQL ERD** storing users, profiles, devices, and health records.",
        "To keep user data safe, the backend focuses on four security highlights: **Stateless JWT** to verify every REST and WebSocket request and keep user data separate, **TOTP 2FA** as a second lock if a password leaks, **AES-256 encryption** to protect sensitive profiles and health data, and **API Rate Limiting** per IP and account to block spam and brute-force attacks."
      ]
    },
    {
      slide: 14,
      title: "AI Experimental Benchmarks",
      cue: "Point to Accuracy on the left, Loss on the right",
      paragraphs: [
        "For AI testing across **15 epochs**, accuracy reaches **99.97%** and loss drops smoothly to **0.011**. Both train and validation lines stay closely aligned, showing good learning with no overfitting."
      ]
    },
    {
      slide: 15,
      title: "Real-World System Performance",
      cue: "Point to the 3 big numbers: 1.2 ms, ~3.5 Hours, Stable Run",
      paragraphs: [
        "On the real **XIAO ESP32-S3** watch, the system hits three key targets: **1.2 ms** inference speed for instant alerts, about **3.5 hours** of battery life, and **stable continuous operation** with clean sensor readings and reliable BLE sync."
      ]
    },
    {
      slide: 16,
      title: "Contributions & Future Roadmap",
      cue: "Gesture to the 3 contribution cards on the left, then F1–F3 on the right",
      paragraphs: [
        "To wrap up, I have three core contributions: an **End-to-End Platform**, **On-Device TinyML**, and **8-Byte Binary & 50Hz IMU** tracking. For future work, I plan to add **BLE OTA updates**, **expanded sensors with TinyLSTM / 1D-CNN**, and a **custom PCB with multi-day deep sleep**. Now, let me show you the live demo!"
      ]
    },
    {
      slide: 17,
      title: "Demo",
      cue: "Hold up the ProWatch AI smartwatch and open the mobile app",
      paragraphs: [
        "Let's jump into the live demo. Right here on my wrist, I'll show how **ProWatch AI** reads live heart rate and SpO₂, runs the **TinyML** risk check completely offline, and sends updates over **BLE** to my mobile app in real time."
      ]
    },
    {
      slide: 18,
      title: "Thank You",
      cue: "Smile, make eye contact with the teachers",
      paragraphs: [
        "And that wraps up my presentation and live demo. Thank you so much for your time and attention, teachers. I'd love to hear your feedback and answer any questions you have!"
      ]
    }
  ];

  const SAMPLE_SCRIPTS_VI = [
    {
      slide: 1,
      title: "Mở đầu — ProWatch AI",
      cue: "Cười tươi, nhìn quý thầy cô rồi chỉ tay sang chiếc đồng hồ bên phải",
      paragraphs: [
        "Dạ em chào quý thầy cô và các bạn. Em là **Lê Hữu Đàn**, sinh viên **BTEC FPT College International**. Hôm nay em xin phép trình bày đồ án tốt nghiệp của mình: **ProWatch AI: Edge Device Smartwatch**.",
        "Đa số đồng hồ sức khỏe hiện nay vẫn cần mạng và máy chủ Cloud để phân tích dữ liệu. Trong đồ án này, em muốn làm ngược lại: xây dựng một **thiết bị biên (Edge Device)** chạy **TinyML** thẳng trên chip **XIAO ESP32-S3**.",
        "Như thầy cô thấy bên phải, đây là chiếc đồng hồ thực tế em đã làm."
      ]
    },
    {
      slide: 2,
      title: "Bố cục nội dung",
      cue: "Đưa mắt lướt nhanh qua 6 phần chính",
      paragraphs: [
        "Đây là lộ trình ngắn gọn cho buổi bảo vệ hôm nay. Em sẽ đi từ lý do chọn xử lý tại biên và mục tiêu đồ án, rồi tới phần cứng chiếc đồng hồ. Tiếp theo là mô hình TinyML, nhận diện hoạt động và tối ưu BLE, rồi đến ứng dụng di động và cơ sở dữ liệu. Cuối buổi sẽ là kết quả kiểm thử và phần demo thực tế.",
        "Sau khi demo xong sẽ có phần hỏi đáp để thầy cô góp ý và đặt câu hỏi ạ."
      ]
    },
    {
      slide: 3,
      title: "Tại sao cần xử lý tại biên",
      cue: "Chỉ sang trái cho vấn đề hiện tại, rồi sang phải cho giải pháp",
      paragraphs: [
        "Vậy tại sao mình cần chạy AI ngay trên đồng hồ thay vì đẩy lên Cloud? Nhìn vào thực tế hiện nay, đồng hồ sức khỏe thương mại thường khá đắt với người dùng phổ thông. Trong khi đó, các thiết bị IoT phụ thuộc Cloud lại cần internet, dễ bị trễ mạng hoặc gián đoạn phân tích AI khi mất kết nối, và liên tục gửi dữ liệu sức khỏe thô ra máy chủ ngoài cũng không tốt cho quyền riêng tư.",
        "Vì vậy, ProWatch AI tập trung giải quyết đúng ba việc: **cảnh báo tức thì ngay cả khi không có mạng**, **phần cứng mở chi phí hợp lý**, và **bảo mật tại chỗ**, xử lý ngay trên tay rồi mới gửi bản ghi đã nén, mã hóa.",
        "Đó là vấn đề em muốn giải quyết."
      ]
    },
    {
      slide: 4,
      title: "Đối tượng & Mục tiêu",
      cue: "Đưa tay lướt nhẹ qua 3 thẻ nội dung",
      paragraphs: [
        "Em thiết kế chiếc đồng hồ này cho ba nhóm người dùng chính: người lớn tuổi cần theo dõi nhịp tim và SpO₂ liên tục, người hay tập thể thao theo dõi vận động, giấc ngủ, và người dùng phổ thông hoặc cộng đồng IoT thích một thiết bị giá mềm, riêng tư.",
        "Để làm được điều đó, em đặt ra ba mục tiêu rõ ràng: thiết kế đồng hồ **XIAO ESP32-S3** tiết kiệm pin, tích hợp **TinyML** lên đồng hồ, và kết nối trọn vẹn với app di động. Nói gọn lại, em muốn cảnh báo sức khỏe đáng tin cậy trở nên dễ tiếp cận hơn với mọi người.",
        "Rõ mục tiêu rồi, giờ em mời thầy cô xem phần cứng thực tế em đã lắp."
      ]
    },
    {
      slide: 5,
      title: "Thiết kế phần cứng",
      cue: "Chỉ sơ đồ mạch bên trái, rồi 2 ảnh mẫu thật bên phải",
      paragraphs: [
        "Đây là toàn bộ linh kiện bên trong đồng hồ. Trái tim của máy là chip **Seeed XIAO ESP32-S3**, nối qua **I²C** với hai cảm biến: **MAX30102** đo nhịp tim/SpO₂ và **MPU6050** đo chuyển động. Máy có màn hình **1.54 inch**, **3 nút cảm ứng** và dùng **pin Li-Po**.",
        "Bên phải là hai ảnh thật chiếc đồng hồ em đã hoàn thiện. Đồng hồ có giao diện khá bắt mắt và được thiết kế nhỏ nhẹ.",
        "Tất nhiên phần cứng mới chỉ là một nửa. Câu hỏi quan trọng nhất là: làm sao đưa được AI vào chạy trên một con chip nhỏ xíu như thế này?"
      ]
    },
    {
      slide: 6,
      title: "TinyML Pipeline: Dữ liệu tới Firmware",
      cue: "Chỉ theo 5 bước từ trái sang phải",
      paragraphs: [
        "Đây là **quy trình TinyML 5 bước** em dùng để đưa dữ liệu thô thành model chạy trên đồng hồ. Em bắt đầu từ thu thập dữ liệu, làm sạch, gán nhãn rủi ro, rồi đem đi huấn luyện và kiểm thử.",
        "Nhưng model AI bình thường thì quá nặng so với vi điều khiển, nên ở bước bốn em **lượng tử hóa sang INT8** để thu gọn dung lượng. Cuối cùng, em chuyển nó thành **mảng byte C++** nạp thẳng vào firmware, giúp **TFLite Micro** suy luận rủi ro theo thời gian thực ngay trên tay.",
        "Giờ mình mở sâu hơn một chút để xem kiến trúc mạng Neural bên trong nhé."
      ]
    },
    {
      slide: 7,
      title: "Kiến trúc mạng Neural & Suy luận tại biên",
      cue: "Chỉ sơ đồ mạng Neural, sau đó nhấn mạnh các thông số chính",
      paragraphs: [
        "Nhìn vào đây, thầy cô có thể thấy sơ đồ mạng **Neural Network** khá đơn giản. Sau khi lọc nhiễu và chuẩn hóa **Z-score** (`z = (x − μ) / σ`), **6 thông số đầu vào** (`HR`, `SpO₂`, `Temp`, `Height`, `Weight`, `BMI`) đi qua đúng hai lớp ẩn nhỏ gồm **8** và **6 nơ-ron**, rồi qua **Sigmoid** để trả về `risk_level`.",
        "Nhờ thiết kế tinh gọn như vậy, cả model chỉ nặng **3,104 Bytes (~3.03 KB)**, chạy trong **4 KB RAM**, mất khoảng **1.2 ms** mà độ chính xác vẫn đạt **99.97%**.",
        "Mặc dù độ chính xác khá cao, nhưng đây cũng chỉ là thông số tham khảo và vẫn có thể sai lệch."
      ]
    },
    {
      slide: 8,
      title: "Thuật toán nhận diện hoạt động",
      cue: "Chỉ từ trên xuống dưới theo sơ đồ: Cảm biến → Lọc nhiễu → Tìm đỉnh → Walk/Run/Rest → nhánh Sleep bên phải",
      paragraphs: [
        "Trước tiên, đồng hồ đọc dữ liệu từ **MPU6050**, sau đó tiến hành lọc nhiễu bằng cách thực hiện tính toán. Dựa vào kết quả đó, máy sẽ phát hiện đỉnh chuyển động để đếm bước chân hoặc tính thời gian đứng yên. Cuối cùng, từ tốc độ bước và nhịp tim, đồng hồ sẽ nhận diện các hoạt động của người dùng.",
        "Vậy là trên cổ tay đã có đủ dữ liệu rủi ro lẫn vận động. Bài toán khó tiếp theo là gửi dữ liệu này sang điện thoại mà không làm tụt pin nhanh."
      ]
    },
    {
      slide: 9,
      title: "Tối ưu giao thức: JSON sang Binary",
      cue: "Chỉ so sánh JSON vs Binary, rồi sang 3 lợi ích bên phải",
      paragraphs: [
        "Ở đây em so sánh gửi **JSON** và **Binary** qua BLE. Chuỗi **JSON** tốn khoảng **120 bytes** và bị chia thành nhiều gói, còn **Binary** chỉ tốn **18 bytes** (nhỏ hơn 85%).",
        "Vì vậy, **Binary** rõ ràng có ưu thế vượt trội hơn: toàn bộ dữ liệu nằm gọn trong **1 gói BLE duy nhất** không bị trễ ghép gói. Kết hợp với **gửi theo lô (batch transmission)** và **lấy mẫu thích ứng (adaptive sampling)**, đồng hồ giảm tần suất phát Bluetooth và tiết kiệm pin đáng kể."
      ]
    },
    {
      slide: 10,
      title: "Kiến trúc hệ sinh thái phần mềm",
      cue: "Lướt tay qua 4 tầng phần mềm",
      paragraphs: [
        "Đây là cách **4 tầng phần mềm** phối hợp với nhau. **Đồng hồ** gửi dữ liệu trực tiếp qua **BLE 5.0** sang ứng dụng di động **React Native**. Tiếp đó, app đồng bộ qua **REST và WebSocket** lên **Backend Spring Boot** để xác thực **JWT** và xử lý nghiệp vụ, rồi lưu toàn bộ lịch sử sức khỏe vào **Supabase PostgreSQL**."
      ]
    },
    {
      slide: 11,
      title: "Ứng dụng di động (1/2)",
      cue: "Chỉ nhanh qua 4 màn hình chính",
      paragraphs: [
        "Đây là bốn màn hình chính của ứng dụng: **Home**, **Heart**, **Sport** và **Statistics**. Người dùng có thể xem nhanh nhịp tim trực tiếp, bước chân, các chế độ tập luyện và biểu đồ sức khỏe hằng ngày."
      ]
    },
    {
      slide: 12,
      title: "Ứng dụng di động (2/2)",
      cue: "Lướt qua 4 màn hình Cài đặt",
      paragraphs: [
        "Còn đây là các màn hình **Cài đặt** để quản lý đồng hồ và cá nhân hóa ứng dụng. Người dùng có thể kết nối Bluetooth, bật thông báo cuộc gọi/tin nhắn, đổi ngôn ngữ, chỉnh cỡ chữ và bật bảo mật **2FA**."
      ]
    },
    {
      slide: 13,
      title: "Backend & Cơ sở dữ liệu (ERD)",
      cue: "Chỉ sơ đồ ERD bên trái, sau đó 4 điểm nổi bật bảo mật bên phải",
      paragraphs: [
        "Bên trái là sơ đồ **ERD 4 bảng trên PostgreSQL** dùng để lưu người dùng, hồ sơ, thiết bị và lịch sử sức khỏe.",
        "Để bảo vệ dữ liệu người dùng, phần Backend tập trung vào bốn điểm nổi bật về bảo mật: **Stateless JWT** xác thực mọi yêu cầu REST và WebSocket để tách biệt dữ liệu từng người dùng, **TOTP 2FA** thêm lớp khóa thứ hai phòng khi lộ mật khẩu, mã hóa **AES-256** bảo vệ thông tin cá nhân và dữ liệu sinh trắc, cùng **API Rate Limiting** theo IP và tài khoản để chặn spam và tấn công brute-force."
      ]
    },
    {
      slide: 14,
      title: "Kết quả thực nghiệm AI",
      cue: "Chỉ biểu đồ Accuracy bên trái và Loss bên phải",
      paragraphs: [
        "Về kiểm thử AI qua **15 epochs**, độ chính xác đạt **99.97%** và hàm mất mát giảm đều xuống **0.011**. Hai đường train và validation bám sát nhau, cho thấy mô hình học tốt và không bị overfitting."
      ]
    },
    {
      slide: 15,
      title: "Hiệu năng hệ thống thực tế",
      cue: "Chỉ 3 con số lớn: 1.2 ms, ~3.5 Hours, Stable Run",
      paragraphs: [
        "Khi chạy thực tế trên **XIAO ESP32-S3**, hệ thống đạt ba điểm chính: suy luận **1.2 ms** cho cảnh báo tức thì, thời lượng pin khoảng **3.5 tiếng**, và **hoạt động ổn định liên tục** với tín hiệu cảm biến mượt và kết nối BLE tin cậy."
      ]
    },
    {
      slide: 16,
      title: "Giá trị cốt lõi & Hướng phát triển",
      cue: "Chỉ 3 giá trị cốt lõi bên trái, sau đó F1–F3 bên phải",
      paragraphs: [
        "Tóm lại, đồ án có ba giá trị cốt lõi: **Hệ sinh thái khép kín**, **TinyML tại biên**, và **tối ưu 8B Binary cùng IMU 50Hz**. Về hướng phát triển, em dự định làm **cập nhật OTA qua BLE**, **mở rộng cảm biến với TinyLSTM / 1D-CNN**, và thiết kế **PCB tùy biến với Deep Sleep đa ngày**. Giờ em xin phép chuyển sang phần demo trực tiếp!"
      ]
    },
    {
      slide: 17,
      title: "Demo thực tế",
      cue: "Giơ đồng hồ ProWatch AI và mở ứng dụng di động",
      paragraphs: [
        "Em xin bắt đầu phần demo thực tế. Ngay trên cổ tay đây, em sẽ minh họa **ProWatch AI** đo nhịp tim và SpO₂ trực tiếp, tự chạy đánh giá rủi ro **TinyML** khi không có mạng, và đẩy dữ liệu thời gian thực qua **BLE** lên ứng dụng di động."
      ]
    },
    {
      slide: 18,
      title: "Cảm ơn & Q&A",
      cue: "Cười tươi, giao tiếp bằng mắt với quý thầy cô",
      paragraphs: [
        "Phần trình bày và demo của em đến đây là hết ạ. Em cảm ơn quý thầy cô và các bạn rất nhiều vì đã lắng nghe. Em rất mong nhận được góp ý và câu hỏi từ hội đồng ạ!"
      ]
    }
  ];

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
      return true;
    } catch (_) {
      return false;
    }
  }

  function normalizeLang(lang) {
    return lang === "vi" ? "vi" : "en";
  }

  function getScriptLang() {
    return normalizeLang(safeStorageGet(LANG_KEY));
  }

  function setScriptLang(lang) {
    const next = normalizeLang(lang);
    safeStorageSet(LANG_KEY, next);
    return next;
  }

  function getStorageKeyForLang(lang) {
    return normalizeLang(lang || getScriptLang()) === "vi" ? STORAGE_KEY_VI : STORAGE_KEY;
  }

  function getSampleList(lang) {
    return normalizeLang(lang || getScriptLang()) === "vi" ? SAMPLE_SCRIPTS_VI : SAMPLE_SCRIPTS;
  }

  function loadUserScripts(lang) {
    const raw = safeStorageGet(getStorageKeyForLang(lang));
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveAllUserScripts(map, lang) {
    safeStorageSet(getStorageKeyForLang(lang), JSON.stringify(map || {}));
  }

  function getUserScript(slideIdx, lang) {
    const activeLang = normalizeLang(lang || getScriptLang());
    const map = loadUserScripts(activeLang);
    const key = String(slideIdx);
    if (Object.prototype.hasOwnProperty.call(map, key) && typeof map[key] === "string") {
      return map[key];
    }
    const list = getSampleList(activeLang);
    return formatSampleText(list[slideIdx]);
  }

  function setUserScript(slideIdx, text, lang) {
    const activeLang = normalizeLang(lang || getScriptLang());
    const map = loadUserScripts(activeLang);
    map[String(slideIdx)] = typeof text === "string" ? text : "";
    saveAllUserScripts(map, activeLang);
    return map;
  }

  function formatSampleText(entry) {
    if (!entry) return "";
    const parts = [];
    if (entry.cue) parts.push(`[${entry.cue}]`);
    if (Array.isArray(entry.paragraphs) && entry.paragraphs.length) {
      parts.push(entry.paragraphs.join("\n\n"));
    }
    return parts.join("\n\n");
  }

  function loadSampleForSlide(slideIdx, lang) {
    const activeLang = normalizeLang(lang || getScriptLang());
    const entry = getSampleList(activeLang)[slideIdx];
    const text = formatSampleText(entry);
    if (text) setUserScript(slideIdx, text, activeLang);
    return text;
  }

  function loadAllSamples(lang) {
    const activeLang = normalizeLang(lang || getScriptLang());
    const map = {};
    getSampleList(activeLang).forEach((entry, idx) => {
      const text = formatSampleText(entry);
      if (text) map[String(idx)] = text;
    });
    saveAllUserScripts(map, activeLang);
    return map;
  }

  function loadFontSize(fallback = 18) {
    const raw = safeStorageGet(FONT_KEY);
    const num = raw ? parseInt(raw, 10) : NaN;
    if (Number.isNaN(num)) return fallback;
    return Math.max(13, Math.min(32, num));
  }

  function saveFontSize(px) {
    const clamped = Math.max(13, Math.min(32, Math.round(px)));
    safeStorageSet(FONT_KEY, String(clamped));
    return clamped;
  }

  function appendInlineTokens(parent, line) {
    const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let lastIdx = 0;
    let match;
    while ((match = tokenRe.exec(line)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(document.createTextNode(line.slice(lastIdx, match.index)));
      }
      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith("*") && token.endsWith("*")) {
        const em = document.createElement("em");
        em.textContent = token.slice(1, -1);
        parent.appendChild(em);
      }
      lastIdx = match.index + token.length;
    }
    if (lastIdx < line.length) {
      parent.appendChild(document.createTextNode(line.slice(lastIdx)));
    }
  }

  function renderScriptToElement(container, rawText, emptyHint) {
    if (!container) return;
    container.innerHTML = "";
    const trimmed = (rawText || "").trim();
    if (!trimmed) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "script-empty-state";
      emptyEl.textContent = emptyHint || "No script entered for this slide yet.";
      container.appendChild(emptyEl);
      return;
    }

    const blocks = trimmed.split(/\n\s*\n/);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i].trim();
      if (!block) continue;

      if (block.startsWith("[") && block.endsWith("]") && !block.slice(1, -1).includes("\n")) {
        const cueEl = document.createElement("div");
        cueEl.className = "script-cue-pill";
        cueEl.textContent = block.slice(1, -1).trim();
        frag.appendChild(cueEl);
        continue;
      }

      const p = document.createElement("p");
      p.className = "script-para";
      const lines = block.split("\n");
      for (let j = 0; j < lines.length; j++) {
        if (j > 0) p.appendChild(document.createElement("br"));
        appendInlineTokens(p, lines[j]);
      }
      frag.appendChild(p);
    }
    container.appendChild(frag);
  }

  window.__PROWATCH_EN_SCRIPTS = SAMPLE_SCRIPTS;
  window.__PROWATCH_VI_SCRIPTS = SAMPLE_SCRIPTS_VI;
  window.__PROWATCH_SCRIPT_STORE = {
    STORAGE_KEY,
    STORAGE_KEY_VI,
    LANG_KEY,
    FONT_KEY,
    SYNC_STORAGE_KEY,
    CHANNEL_NAME,
    getScriptLang,
    setScriptLang,
    getSampleList,
    loadUserScripts,
    saveAllUserScripts,
    getUserScript,
    setUserScript,
    loadSampleForSlide,
    loadAllSamples,
    loadFontSize,
    saveFontSize,
    renderScriptToElement,
    safeStorageGet,
    safeStorageSet
  };
})();
