const socket = io();

// 화면 전환
function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 2500);
}

// 상태
let isHost = false;
let myName = '';
let roleRevealed = false;
let gameData = null;
let selectedCategory = '랜덤';

// 홈 화면
document.getElementById('btn-create').addEventListener('click', () => {
  const name = document.getElementById('input-name').value.trim();
  if (!name) return showToast('닉네임을 입력하세요');
  myName = name;
  socket.emit('create-room', name);
});

document.getElementById('btn-join').addEventListener('click', () => {
  const name = document.getElementById('input-name').value.trim();
  const code = document.getElementById('input-code').value.trim();
  if (!name) return showToast('닉네임을 입력하세요');
  if (!code) return showToast('방 코드를 입력하세요');
  myName = name;
  socket.emit('join-room', { code, name });
});

// 로비
function updateLobby(players, hostName) {
  const list = document.getElementById('player-list');
  const count = document.getElementById('player-count');
  count.textContent = players.length;
  list.innerHTML = players
    .map(
      (p) =>
        `<li>${p}${p === (hostName || players[0]) ? '<span class="host-badge">방장</span>' : ''}</li>`
    )
    .join('');

  if (isHost) {
    document.getElementById('btn-start').style.display = 'block';
    document.getElementById('category-select').style.display = 'block';
    document.getElementById('lobby-msg').style.display = 'none';
    document.getElementById('btn-start').disabled = players.length < 3;
  } else {
    document.getElementById('btn-start').style.display = 'none';
    document.getElementById('category-select').style.display = 'none';
    document.getElementById('lobby-msg').style.display = 'block';
  }
}

function renderCategories(categories) {
  const container = document.getElementById('category-buttons');
  container.innerHTML = categories
    .map((c) => `<button class="category-btn${c === '랜덤' ? ' selected' : ''}" data-cat="${c}">${c}</button>`)
    .join('');
  selectedCategory = '랜덤';

  container.querySelectorAll('.category-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.category-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedCategory = btn.dataset.cat;
    });
  });
}

socket.on('room-created', ({ code, players, categories }) => {
  isHost = true;
  document.getElementById('display-code').textContent = code;
  renderCategories(categories);
  updateLobby(players);
  showScreen('screen-lobby');
});

socket.on('room-joined', ({ code, players, host, categories }) => {
  isHost = false;
  document.getElementById('display-code').textContent = code;
  renderCategories(categories);
  updateLobby(players, host);
  showScreen('screen-lobby');
});

socket.on('player-joined', ({ players }) => {
  updateLobby(players);
  showToast('새로운 플레이어 참가!');
});

socket.on('player-left', ({ players, leftPlayer, newHost }) => {
  if (newHost === myName) isHost = true;
  updateLobby(players, newHost);
  showToast(`${leftPlayer} 퇴장`);
});

// 게임 시작
document.getElementById('btn-start').addEventListener('click', () => {
  socket.emit('start-game', selectedCategory);
});

socket.on('game-started', (data) => {
  gameData = data;
  roleRevealed = false;

  const card = document.getElementById('role-card');
  const tapMsg = document.getElementById('role-tap-msg');
  const content = document.getElementById('role-content');

  card.className = 'role-card';
  tapMsg.style.display = 'block';
  content.classList.add('hidden');

  showScreen('screen-role');
});

// 역할 카드 탭
document.getElementById('role-card').addEventListener('click', () => {
  if (roleRevealed) return;
  roleRevealed = true;

  const card = document.getElementById('role-card');
  const tapMsg = document.getElementById('role-tap-msg');
  const content = document.getElementById('role-content');

  tapMsg.style.display = 'none';
  content.classList.remove('hidden');

  if (gameData.isFake) {
    card.classList.add('fake');
    document.getElementById('role-icon').textContent = '\uD83D\uDD76\uFE0F';
    document.getElementById('role-category').textContent = `카테고리: ${gameData.category}`;
    document.getElementById('role-topic').textContent = '???';
    document.getElementById('role-label').textContent = '당신은 가짜 예술가입니다!';
    document.getElementById('role-label').style.color = 'var(--danger)';
  } else {
    card.classList.add('real');
    document.getElementById('role-icon').textContent = '\uD83C\uDFA8';
    document.getElementById('role-category').textContent = `카테고리: ${gameData.category}`;
    document.getElementById('role-topic').textContent = gameData.topic;
    document.getElementById('role-label').textContent = '진짜 예술가';
    document.getElementById('role-label').style.color = 'var(--success)';
  }
});

// 투표
document.getElementById('btn-vote').addEventListener('click', () => {
  const voteList = document.getElementById('vote-list');
  voteList.innerHTML = gameData.players
    .map(
      (name) =>
        `<button class="vote-btn" data-name="${name}">${name}${name === myName ? ' (나)' : ''}</button>`
    )
    .join('');

  voteList.querySelectorAll('.vote-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      voteList.querySelectorAll('.vote-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');

      setTimeout(() => {
        socket.emit('submit-vote', btn.dataset.name);
        document.getElementById('vote-waiting').classList.remove('hidden');
        voteList.querySelectorAll('.vote-btn').forEach((b) => (b.disabled = true));
      }, 300);
    });
  });

  showScreen('screen-vote');
});

socket.on('vote-progress', ({ voted, total }) => {
  document.getElementById('vote-count').textContent = voted;
  document.getElementById('vote-total').textContent = total;
});

socket.on('vote-result', ({ votes, fakePlayer, topic, category, caught }) => {
  document.getElementById('result-title').textContent = caught
    ? '\uD83C\uDF89 가짜를 찾았다!'
    : '\uD83D\uDD76\uFE0F 가짜가 살아남았다!';
  document.getElementById('result-title').style.color = caught ? 'var(--success)' : 'var(--danger)';
  document.getElementById('result-fake').textContent = fakePlayer;
  document.getElementById('result-category').textContent = category;
  document.getElementById('result-topic').textContent = topic;

  const resultsDiv = document.getElementById('vote-results');
  resultsDiv.innerHTML = Object.entries(votes)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([name, count]) =>
        `<div class="vote-result-row ${name === fakePlayer ? 'is-fake' : ''}">
          <span class="name">${name}${name === fakePlayer ? ' \uD83D\uDD76\uFE0F' : ''}</span>
          <span class="count">${count}표</span>
        </div>`
    )
    .join('');

  if (isHost) {
    document.getElementById('btn-restart').style.display = 'block';
  }
  showScreen('screen-result');
});

// 다시하기 / 홈
document.getElementById('btn-restart').addEventListener('click', () => {
  socket.emit('restart-game');
});

document.getElementById('btn-home').addEventListener('click', () => {
  location.reload();
});

socket.on('back-to-lobby', ({ players }) => {
  document.getElementById('btn-restart').style.display = 'none';
  updateLobby(players);
  showScreen('screen-lobby');
});

socket.on('error-msg', (msg) => {
  showToast(msg);
});

socket.on('disconnect', () => {
  showToast('서버 연결이 끊어졌습니다');
});
