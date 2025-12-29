let quizData = { questions: [], answers: {}, time: 0 };
let currentIdx = 0;
let timerId;

async function init() {
    const saved = sessionStorage.getItem('quiz_results');
    if (saved) {
        quizData = JSON.parse(saved);
    } else {
        const res = await fetch('questions.json');
        const all = await res.json();
        quizData.questions = all.sort(() => 0.5 - Math.random()).slice(0, 30);
    }

    const jump = sessionStorage.getItem('jump_to_idx');
    if (jump !== null) { currentIdx = parseInt(jump); sessionStorage.removeItem('jump_to_idx'); }

    setupJump();
    startTimer();
    render();
}

function startTimer() {
    timerId = setInterval(() => {
        quizData.time++;
        const h = String(Math.floor(quizData.time/3600)).padStart(2,'0');
        const m = String(Math.floor((quizData.time%3600)/60)).padStart(2,'0');
        const s = String(quizData.time%60).padStart(2,'0');
        document.getElementById('timer-val').innerText = `${h}:${m}:${s}`;
    }, 1000);
}

function render() {
    const q = quizData.questions[currentIdx];
    document.getElementById('q-id').innerText = `Q${currentIdx + 1}`;
    document.getElementById('q-topic').innerText = q.topic;
    document.getElementById('q-code').textContent = q.code;
    const diff = document.getElementById('q-difficulty');
    diff.innerText = q.difficulty;
    diff.className = `badge badge-${q.difficulty === '易' ? 'easy' : q.difficulty === '中' ? 'medium' : 'hard'}`;
    
    const container = document.getElementById('options-container');
    container.innerHTML = '';
    q.options.forEach((opt, i) => {
        const btn = document.createElement('div');
        const label = String.fromCharCode(65 + i);
        btn.className = `btn-option ${quizData.answers[currentIdx] === label ? 'selected' : ''}`;
        btn.innerText = opt;
        btn.onclick = () => { quizData.answers[currentIdx] = label; render(); };
        container.appendChild(btn);
    });
    Prism.highlightAll();
    sessionStorage.setItem('quiz_results', JSON.stringify(quizData));
}

function setupJump() {
    const s = document.getElementById('jump-select');
    quizData.questions.forEach((_, i) => s.innerHTML += `<option value="${i}">第 ${i+1} 題</option>`);
}

function jumpTo(i) { if(i!=="") { currentIdx = parseInt(i); render(); } }
function nextQuestion() { if(currentIdx < 29) { currentIdx++; render(); } }
function prevQuestion() { if(currentIdx > 0) { currentIdx--; render(); } }
function saveAndGoToList() { location.href = 'results_list.html'; }
window.onload = init;