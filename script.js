/**
 * APCS Python 程式識讀練習系統 - 核心邏輯
 */

let allQuestions = [];
let currentIdx = 0;
let correctCount = 0;
let answeredCount = 0;

// =========================================
// 1. 刷題模式進入前的檢查 (全域函式)
// =========================================
function checkQuizProgress(event) {
    if (event) event.preventDefault();
    
    // 檢查是否有刷題紀錄
    const savedData = sessionStorage.getItem('quiz_results');
    
    if (savedData) {
        // 跳出提示訊息確認
        const userChoice = confirm("你要回到前一次的作答嗎？");
        
        if (!userChoice) {
            // 使用者選擇 No: 清除舊紀錄以產生新題目
            sessionStorage.removeItem('quiz_results');
            sessionStorage.removeItem('jump_to_idx');
            sessionStorage.removeItem('quiz_start_time');
        }
    }
    
    // 跳轉至刷題頁面
    window.location.href = 'quiz.html';
}

// =========================================
// 2. 系統初始化與進度載入
// =========================================
async function loadData() {
    // 頁面檢查：若非練習頁面則停止執行後續渲染邏輯
    if (!document.getElementById('q-code')) return;

    try {
        const response = await fetch('questions.json');
        if (!response.ok) throw new Error('檔案讀取失敗');
        
        allQuestions = await response.json();
        
        // 恢復練習進度
        const savedProgress = localStorage.getItem('apcs_python_progress');
        if (savedProgress && allQuestions[savedProgress]) {
            currentIdx = parseInt(savedProgress);
        }

        // 恢復正確率
        const savedCorrect = localStorage.getItem('apcs_python_correct');
        const savedAnswered = localStorage.getItem('apcs_python_answered');
        if (savedCorrect) correctCount = parseInt(savedCorrect);
        if (savedAnswered) answeredCount = parseInt(savedAnswered);

        renderQuestion();
        updateStats();
    } catch (error) {
        console.error("載入失敗:", error);
        // 僅在發生非預期錯誤時報警
        if (error.name !== 'TypeError') {
            alert("無法載入題目資料，請確保您正在使用本地伺服器（如 Live Server）開啟網頁。");
        }
    }
}

// =========================================
// 3. 題目渲染與檢查邏輯 (練習模式)
// =========================================
function renderQuestion() {
    const q = allQuestions[currentIdx];
    if (!q) return;

    document.getElementById('progress-val').innerText = `${currentIdx + 1} / ${allQuestions.length}`;
    document.getElementById('q-id').innerText = q.id;
    
    const diffBadge = document.getElementById('q-difficulty');
    diffBadge.innerText = q.difficulty;
    diffBadge.className = 'badge'; 
    if (q.difficulty === '易') diffBadge.classList.add('badge-easy');
    else if (q.difficulty === '中') diffBadge.classList.add('badge-medium');
    else if (q.difficulty === '難') diffBadge.classList.add('badge-hard');

    document.getElementById('q-topic').innerText = q.topic;
    document.getElementById('q-code').textContent = q.code;
    
    const inputArea = document.getElementById('q-input');
    if (q.input) {
        inputArea.innerText = `【本題測試案例輸入】\n${q.input}`;
        inputArea.style.display = 'block';
    } else {
        inputArea.style.display = 'none';
    }

    const optionsContainer = document.getElementById('options-container');
    optionsContainer.innerHTML = '';
    q.options.forEach((optText, index) => {
        const btn = document.createElement('div');
        btn.className = 'btn-option';
        btn.innerText = optText;
        btn.onclick = () => checkAnswer(String.fromCharCode(65 + index));
        optionsContainer.appendChild(btn);
    });

    document.getElementById('explanation').style.display = 'none';
    
    // 同步上下兩組按鈕
    const isFirst = (currentIdx === 0);
    const isLast = (currentIdx === allQuestions.length - 1);
    document.querySelectorAll('.nav-btn-prev').forEach(btn => btn.disabled = isFirst);
    document.querySelectorAll('.nav-btn-next').forEach(btn => btn.disabled = isLast);

    if (window.Prism) Prism.highlightAll();
    localStorage.setItem('apcs_python_progress', currentIdx);
}

function checkAnswer(selected) {
    const q = allQuestions[currentIdx];
    const expDiv = document.getElementById('explanation');
    const expText = document.getElementById('exp-text');
    
    answeredCount++;
    expDiv.style.display = 'block';
    
    if (selected === q.answer) {
        correctCount++;
        expDiv.style.borderLeftColor = "#2ecc71";
        expText.innerHTML = `<span style="color:#2ecc71; font-weight:bold;">✔ 正確！</span> 答案為 (${q.answer})。<br><br>${q.explanation}`;
    } else {
        expDiv.style.borderLeftColor = "#e74c3c";
        expText.innerHTML = `<span style="color:#e74c3c; font-weight:bold;">✘ 答錯了。</span> 您的選擇是 (${selected})，正確答案應為 (${q.answer})。<br><br>${q.explanation}`;
    }
    
    localStorage.setItem('apcs_python_correct', correctCount);
    localStorage.setItem('apcs_python_answered', answeredCount);
    updateStats();
    expDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function updateStats() {
    const acc = document.getElementById('accuracy-val');
    if (acc && answeredCount > 0) {
        acc.innerText = `${Math.round((correctCount / answeredCount) * 100)}%`;
    }
}

function nextQuestion() { if (currentIdx < allQuestions.length - 1) { currentIdx++; renderQuestion(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }
function prevQuestion() { if (currentIdx > 0) { currentIdx--; renderQuestion(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }

function showExplanation() {
    const q = allQuestions[currentIdx];
    const expDiv = document.getElementById('explanation');
    const expText = document.getElementById('exp-text');
    expDiv.style.display = 'block';
    expDiv.style.borderLeftColor = "#f1c40f";
    expText.innerHTML = `<strong>標準答案為 (${q.answer})</strong><br><br>${q.explanation}`;
    expDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

window.onload = loadData;