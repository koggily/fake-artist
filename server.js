const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();

const topics = {
  '동물': ['고양이', '강아지', '코끼리', '펭귄', '기린', '돌고래', '토끼', '사자', '호랑이', '곰', '판다', '앵무새', '거북이', '여우', '늑대'],
  '음식': ['피자', '치킨', '김치찌개', '라면', '초밥', '햄버거', '떡볶이', '삼겹살', '파스타', '비빔밥', '타코', '카레', '짜장면', '돈까스', '샐러드'],
  '장소': ['학교', '병원', '공항', '놀이공원', '도서관', '해변', '산', '편의점', '영화관', '카페', '지하철', '공원', '수영장', '박물관', '우주'],
  '사물': ['우산', '가위', '시계', '안경', '자전거', '피아노', '카메라', '책', '연필', '거울', '풍선', '양초', '열쇠', '모자', '신발'],
  '직업': ['의사', '소방관', '경찰', '요리사', '선생님', '우주비행사', '가수', '화가', '운동선수', '과학자', '마술사', '탐정', '해적', '닌자', '로봇'],
  '중국': ['마라탕', '훠궈', '타오바오', '디디추싱', '위챗', '알리페이', '바이주', '칭다오맥주', '고량주', '만리장성', '천안문', '지하철', '공유자전거', '빙탕후루', '졸업사진', '기숙사', '식당카드', '쿠아이디', '밀크티', '촨촨샹'],
};

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

io.on('connection', (socket) => {
  let currentRoom = null;
  let currentName = null;

  socket.on('create-room', (name) => {
    let code;
    do {
      code = generateRoomCode();
    } while (rooms.has(code));

    const room = {
      code,
      host: socket.id,
      players: [{ id: socket.id, name }],
      state: 'lobby',
    };
    rooms.set(code, room);
    currentRoom = code;
    currentName = name;
    socket.join(code);
    const categories = ['랜덤', ...Object.keys(topics)];
    socket.emit('room-created', { code, players: room.players.map((p) => p.name), categories });
  });

  socket.on('join-room', ({ code, name }) => {
    const upperCode = code.toUpperCase();
    const room = rooms.get(upperCode);

    if (!room) {
      socket.emit('error-msg', '존재하지 않는 방 코드입니다.');
      return;
    }
    if (room.state !== 'lobby') {
      socket.emit('error-msg', '이미 게임이 진행 중입니다.');
      return;
    }
    if (room.players.some((p) => p.name === name)) {
      socket.emit('error-msg', '이미 사용 중인 이름입니다.');
      return;
    }

    room.players.push({ id: socket.id, name });
    currentRoom = upperCode;
    currentName = name;
    socket.join(upperCode);

    const playerNames = room.players.map((p) => p.name);
    const categories = ['랜덤', ...Object.keys(topics)];
    socket.emit('room-joined', { code: upperCode, players: playerNames, host: room.players[0].name, categories });
    socket.to(upperCode).emit('player-joined', { players: playerNames });
  });

  socket.on('start-game', (selectedCategory) => {
    const room = rooms.get(currentRoom);
    if (!room || room.host !== socket.id) return;
    if (room.players.length < 3) {
      socket.emit('error-msg', '최소 3명이 필요합니다.');
      return;
    }

    room.state = 'playing';

    const categoryNames = Object.keys(topics);
    const category = (!selectedCategory || selectedCategory === '랜덤')
      ? pickRandom(categoryNames)
      : selectedCategory;
    const topic = pickRandom(topics[category]);
    const fakeIndex = Math.floor(Math.random() * room.players.length);

    room.currentTopic = topic;
    room.currentCategory = category;
    room.fakePlayerId = room.players[fakeIndex].id;
    room.fakePlayerName = room.players[fakeIndex].name;
    room.votes = {};

    room.players.forEach((player) => {
      const isFake = player.id === room.fakePlayerId;
      io.to(player.id).emit('game-started', {
        category,
        topic: isFake ? null : topic,
        isFake,
        players: room.players.map((p) => p.name),
      });
    });
  });

  socket.on('submit-vote', (votedName) => {
    const room = rooms.get(currentRoom);
    if (!room || room.state !== 'playing') return;

    room.votes[socket.id] = votedName;

    if (Object.keys(room.votes).length === room.players.length) {
      const voteCounts = {};
      Object.values(room.votes).forEach((name) => {
        voteCounts[name] = (voteCounts[name] || 0) + 1;
      });

      const maxVotes = Math.max(...Object.values(voteCounts));
      const mostVoted = Object.entries(voteCounts)
        .filter(([, count]) => count === maxVotes)
        .map(([name]) => name);

      const caught = mostVoted.includes(room.fakePlayerName);

      io.to(currentRoom).emit('vote-result', {
        votes: voteCounts,
        fakePlayer: room.fakePlayerName,
        topic: room.currentTopic,
        category: room.currentCategory,
        caught,
      });

      room.state = 'lobby';
      room.votes = {};
    } else {
      io.to(currentRoom).emit('vote-progress', {
        voted: Object.keys(room.votes).length,
        total: room.players.length,
      });
    }
  });

  socket.on('restart-game', () => {
    const room = rooms.get(currentRoom);
    if (!room || room.host !== socket.id) return;
    room.state = 'lobby';
    room.votes = {};
    const playerNames = room.players.map((p) => p.name);
    io.to(currentRoom).emit('back-to-lobby', { players: playerNames });
  });

  socket.on('disconnect', () => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;

    room.players = room.players.filter((p) => p.id !== socket.id);

    if (room.players.length === 0) {
      rooms.delete(currentRoom);
      return;
    }

    if (room.host === socket.id) {
      room.host = room.players[0].id;
    }

    const playerNames = room.players.map((p) => p.name);
    io.to(currentRoom).emit('player-left', {
      players: playerNames,
      leftPlayer: currentName,
      newHost: room.players[0].name,
    });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`서버 실행 중: http://localhost:${PORT}`);
});
