window.onload = () => {
    const data = JSON.parse(sessionStorage.getItem('quiz_results'));
    const grid = document.getElementById('status-grid');
    const answeredCount = Object.keys(data.answers).length;
    
    for (let i = 0; i < 30; i++) {
        const item = document.createElement('div');
        item.className = 'grid-item';
        item.innerText = `Q${i + 1}: ${data.answers[i] ? 'V' : ''}`;
        item.onclick = () => { sessionStorage.setItem('jump_to_idx', i); location.href = 'quiz.html'; };
        grid.appendChild(item);
    }

    const fmt = (s) => `${Math.floor(s/3600)}小時${Math.floor((s%3600)/60)}分${s%60}秒`;
    document.getElementById('stats-text').innerHTML = `
        <p>尚有 <b style="color:red;">${30 - answeredCount}</b> 題未作答</p>
        <p>已使用 <b>${fmt(data.time)}</b> 作答</p>
        <p>每題平均作答時間為 <b>${fmt(Math.floor(data.time / Math.max(1, answeredCount)))}</b></p>
    `;
};