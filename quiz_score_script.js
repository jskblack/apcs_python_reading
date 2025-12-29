/**
 * 刷題模式 - 介面三：成績結算邏輯 (修正版)
 */
let quizData = null;

function initScorePage() {
    // 1. 從 sessionStorage 讀取資料
    const rawData = sessionStorage.getItem('quiz_results');
    
    if (!rawData) {
        // 若無資料則退回首頁
        location.href = 'index.html';
        return;
    }

    // 2. 將資料解析並存入全域變數 quizData 中，供後續渲染與彈窗使用
    quizData = JSON.parse(rawData);

    // 3. 【重要】讀取完畢後立即清除 sessionStorage
    // 這樣下次從首頁進入時，就不會再詢問是否回到舊進度
    sessionStorage.removeItem('quiz_results');
    sessionStorage.removeItem('jump_to_idx');
    sessionStorage.removeItem('quiz_start_time');

    // 4. 開始處理成績與渲染畫面
    processResults();
}

function processResults() {
    let correct = 0;
    let answeredCount = Object.keys(quizData.answers).length;
    const resultList = document.getElementById('result-list-container');
    
    // 清空清單容器
    resultList.innerHTML = '';

    // 生成右側列表並判定對錯
    quizData.questions.forEach((q, i) => {
        const userAnswer = quizData.answers[i];
        const isCorrect = (userAnswer === q.answer);
        if (isCorrect) correct++;

        const item = document.createElement('div');
        item.className = 'result-row';
        item.innerHTML = `
            <button class="q-review-btn" onclick="showQuestionDetail(${i})">Q${i+1}</button>
            <div class="status-tag ${isCorrect ? 'tag-correct' : 'tag-wrong'}">
                ${isCorrect ? 'V 正確' : 'X 錯誤'}
            </div>
        `;
        resultList.appendChild(item);
    });

    // 成績計算 (總分100，捨去小數位)
    const rawScore = Math.floor((correct * 100) / 30);
    const wrongCount = 30 - correct;

    // 判定級分區間
    let grade = 1;
    if (rawScore >= 90) grade = 5;
    else if (rawScore >= 70) grade = 4;
    else if (rawScore >= 50) grade = 3;
    else if (rawScore >= 30) grade = 2;

    // 渲染左側成績資訊
    document.getElementById('correct-count').innerText = correct;
    document.getElementById('wrong-count').innerText = wrongCount;
    document.getElementById('answered-count').innerText = answeredCount;
    document.getElementById('finish-time').innerText = formatTimeText(quizData.time);
    document.getElementById('raw-score').innerText = rawScore;
    document.getElementById('grade-val').innerText = `${grade} 級分`;
}

// 彈出視窗：顯示題目、選項、詳解
function showQuestionDetail(idx) {
    const q = quizData.questions[idx];
    document.getElementById('question-modal').style.display = 'flex';
    document.getElementById('modal-q-id').innerText = `${q.id} (正確答案: ${q.answer})`;
    document.getElementById('modal-code').textContent = q.code;
    document.getElementById('modal-explanation').innerText = q.explanation;

    const optContainer = document.getElementById('modal-options');
    optContainer.innerHTML = '';
    q.options.forEach(opt => {
        const div = document.createElement('div');
        div.className = 'opt-mini';
        div.innerText = opt;
        optContainer.appendChild(div);
    });

    // 觸發 Prism 語法高亮
    if (window.Prism) Prism.highlightAll();
}

function closeModal() {
    document.getElementById('question-modal').style.display = 'none';
}

function restart() {
    // 重新刷題：因為 sessionStorage 已在 init 時清除，直接跳轉即可
    location.href = 'quiz.html';
}

function formatTimeText(s) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${h}小時${m}分${sec}秒`;
}

window.onload = initScorePage;