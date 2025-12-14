let currentMode = 'speaking';
let mediaRecorder;
let audioChunks = [];
let audioBlob = null;
let countdownInterval;

// === 新增：狀態旗標，用來紀錄是否已經有評分結果 ===
let hasSpeakingResponse = false;
let hasWritingResponse = false;

// DOM 元素快取
const startPracticeBtn = document.getElementById('start-practice-btn');
const stopBtn = document.getElementById('stop-btn');
const timerDisplay = document.getElementById('timer-display');
const statusDisplay = document.getElementById('status-display');
const audioPlayback = document.getElementById('audio-playback');
const submitSpeakingBtn = document.getElementById('submit-speaking-btn');

// ==========================================
// 1. 切換 Speaking / Writing 模式
// ==========================================
function switchTab(mode) {
    currentMode = mode;

    // 處理按鈕樣式
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    const activeBtnIndex = mode === 'speaking' ? 0 : 1;
    document.querySelectorAll('.tab-btn')[activeBtnIndex].classList.add('active');
    
    // 處理主要練習區顯示
    document.querySelectorAll('.practice-area').forEach(area => area.style.display = 'none');
    document.getElementById(`${mode}-area`).style.display = 'block';

    // 處理題目區切換
    const speakingBox = document.getElementById('q-box-speaking');
    const writingBox = document.getElementById('q-box-writing');

    if (mode === 'speaking') {
        speakingBox.style.display = 'block';
        writingBox.style.display = 'none';
    } else {
        speakingBox.style.display = 'none';
        writingBox.style.display = 'block';
    }

    // === 重點修改：處理評分結果區的顯示邏輯 ===
    const feedbackCard = document.getElementById('feedback-card');
    const feedbackSpeaking = document.getElementById('feedback-area-speaking');
    const feedbackWriting = document.getElementById('feedback-area-writing');

    // 先根據模式切換內部子區塊的顯示 (這部分不變)
    if (mode === 'speaking') {
        feedbackSpeaking.style.display = 'block';
        feedbackWriting.style.display = 'none';
        
        // 【新增邏輯】如果這個模式還沒提交過，就隱藏整個大卡片；有提交過才顯示
        if (hasSpeakingResponse) {
            feedbackCard.style.display = 'block';
        } else {
            feedbackCard.style.display = 'none';
        }
    } else {
        feedbackSpeaking.style.display = 'none';
        feedbackWriting.style.display = 'block';

        // 【新增邏輯】寫作模式同理
        if (hasWritingResponse) {
            feedbackCard.style.display = 'block';
        } else {
            feedbackCard.style.display = 'none';
        }
    }
}

// ==========================================
// 2. 生成題目功能
// ==========================================
document.getElementById('generate-btn').addEventListener('click', async () => {
    const targetId = currentMode === 'speaking' ? 'question-speaking' : 'question-writing';
    const display = document.getElementById(targetId);
    
    display.innerText = "正在生成題目中...";
    
    try {
        const response = await fetch('/api/generate_question', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: currentMode })
        });
        const data = await response.json();
        display.innerText = data.question;
    } catch (error) {
        display.innerText = "生成失敗，請稍後再試。";
        console.error(error);
    }
});

// ==========================================
// 3. 口說錄音流程控制
// ==========================================
startPracticeBtn.addEventListener('click', async () => {
    resetUI();
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        setupMediaRecorderEvents();
        startPreparationPhase();
    } catch (err) {
        alert("無法存取麥克風，請確認瀏覽器權限！");
        console.error(err);
    }
});

function setupMediaRecorderEvents() {
    audioChunks = [];
    mediaRecorder.ondataavailable = event => {
        audioChunks.push(event.data);
    };

    mediaRecorder.onstop = () => {
        audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        const audioUrl = URL.createObjectURL(audioBlob);
        audioPlayback.src = audioUrl;
        audioPlayback.style.display = 'block';
        submitSpeakingBtn.style.display = 'block';
        
        statusDisplay.innerText = "錄音結束";
        statusDisplay.style.color = "#333";
        timerDisplay.classList.remove('timer-recording');
    };
}

function startPreparationPhase() {
    let timeLeft = 15;
    
    startPracticeBtn.classList.remove('btn-recording');
    startPracticeBtn.classList.add('btn-prep');
    startPracticeBtn.innerHTML = '👀 準備中... (請構思)';
    startPracticeBtn.disabled = true;
    
    stopBtn.disabled = false;
    stopBtn.style.display = 'inline-block';
    
    statusDisplay.innerText = "準備時間";
    statusDisplay.style.color = "#f39c12";
    timerDisplay.classList.add('timer-prep');
    updateTimerText(timeLeft);

    countdownInterval = setInterval(() => {
        timeLeft--;
        updateTimerText(timeLeft);

        if (timeLeft <= 0) {
            clearInterval(countdownInterval);
            startRecordingPhase();
        }
    }, 1000);
}

function startRecordingPhase() {
    timerDisplay.classList.remove('timer-prep');
    timerDisplay.classList.add('timer-recording');
    statusDisplay.innerText = "🎙️ 錄音中！";
    statusDisplay.style.color = "#e74c3c";
    
    startPracticeBtn.classList.remove('btn-prep');
    startPracticeBtn.classList.add('btn-recording');
    startPracticeBtn.innerHTML = '🔴 錄音進行中...';
    startPracticeBtn.disabled = true;

    mediaRecorder.start();

    let timeLeft = 45;
    updateTimerText(timeLeft);

    countdownInterval = setInterval(() => {
        timeLeft--;
        updateTimerText(timeLeft);

        if (timeLeft <= 0) {
            clearInterval(countdownInterval);
            stopRecording();
        }
    }, 1000);
}

function stopRecording() {
    clearInterval(countdownInterval);
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    
    startPracticeBtn.classList.remove('btn-prep', 'btn-recording');
    startPracticeBtn.disabled = false;
    startPracticeBtn.style.display = 'inline-block';
    startPracticeBtn.innerHTML = '🔄 重新練習';
    
    stopBtn.disabled = true;
    timerDisplay.classList.remove('timer-prep', 'timer-recording');
    statusDisplay.innerText = "練習結束";
    statusDisplay.style.color = "#333";
}

stopBtn.addEventListener('click', stopRecording);

// ==========================================
// 4. 提交評分邏輯 (口說 & 寫作)
// ==========================================

// 口說提交
submitSpeakingBtn.addEventListener('click', async () => {
    if (!audioBlob) return alert("請先錄音！");
    
    const formData = new FormData();
    formData.append('audio', audioBlob, 'speaking.webm');
    
    updateFeedbackUI("⏳ Gemini 老師正在聽你的錄音，請稍候...", "speaking");
    
    try {
        const response = await fetch('/api/submit_answer', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        updateFeedbackUI(data.feedback, "speaking");
    } catch (err) {
        updateFeedbackUI("❌ 發生錯誤，請重試。", "speaking");
        console.error(err);
    }
});

// 寫作提交
document.getElementById('submit-writing-btn').addEventListener('click', async () => {
    const fileInput = document.getElementById('writing-file');
    const textInput = document.getElementById('writing-input');
    const file = fileInput.files[0];
    const textContent = textInput.value;

    if (!file && !textContent.trim()) {
        alert("請上傳檔案或是直接輸入文章內容！");
        return;
    }

    const formData = new FormData();
    if (file) {
        formData.append('writing_file', file);
        formData.append('source_type', 'file');
    } else {
        formData.append('text_content', textContent);
        formData.append('source_type', 'text');
    }
    
    updateFeedbackUI("⏳ Gemini 老師正在閱讀你的文章，請稍候...", "writing");

    try {
        const response = await fetch('/api/submit_answer', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        updateFeedbackUI(data.feedback, "writing");
    } catch (error) {
        updateFeedbackUI("❌ 發生錯誤，請重試。", "writing");
        console.error(error);
    }
});

// ==========================================
// 5. 核心 UI 更新邏輯
// ==========================================
function updateFeedbackUI(text, mode) {
    // 1. 設定旗標
    if (mode === 'speaking') {
        hasSpeakingResponse = true;
    } else if (mode === 'writing') {
        hasWritingResponse = true;
    }

    // 2. 顯示大卡片
    const feedbackCard = document.getElementById('feedback-card');
    feedbackCard.style.display = 'block';

    // 3. 更新內容 (關鍵修改在這裡！)
    const targetId = mode === 'speaking' ? 'feedback-content-speaking' : 'feedback-content-writing';
    const contentBox = document.getElementById(targetId);

    if(contentBox) {
        // 【修改前】 contentBox.innerText = text;
        
        // 【修改後】 使用 marked.parse 將 Markdown 轉為 HTML
        contentBox.innerHTML = marked.parse(text);
        
        // 捲動視窗
        if (currentMode === mode) {
            feedbackCard.scrollIntoView({ behavior: 'smooth' });
        }
    }
}

function updateTimerText(seconds) {
    const formatted = seconds < 10 ? `00:0${seconds}` : `00:${seconds}`;
    timerDisplay.innerText = formatted;
}

function resetUI() {
    // 1. 隱藏錄音播放器與提交按鈕
    audioPlayback.style.display = 'none';
    submitSpeakingBtn.style.display = 'none';
    
    // 2. 重置計時器顯示
    timerDisplay.innerText = "00:15";

    // 3. 【新增】隱藏評分卡片
    document.getElementById('feedback-card').style.display = 'none';
    
    // 4. 【新增】重置口說狀態旗標
    // 這樣做是為了防止使用者在錄音中途切換分頁時，舊的評分又因 switchTab 的邏輯而跑出來
    hasSpeakingResponse = false; 
}