const express = require('express');
const { WebSocketServer } = require('ws');

const app = express();
const PORT = process.env.PORT || 3000;

// El código que los usuarios deben poner si eligen registrarse como DJ
const CODIGO_MAESTRO_DJ = "203040";

// Almacenamiento en memoria para usuarios y salas activas
let usuariosDB = []; 
let djsActivos = {}; // Estructura: { djWsId: { ws, nombreCanal, nombreDJ, oyentesSockets: {} } }

// ========================================================
// 1. INTERFACES GRÁFICAS INTEGRADAS (HTML/CSS/JAVASCRIPT)
// ========================================================

// --- PÁGINA 1: INICIO DE SESIÓN Y REGISTRO ---
const indexHTML = `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>DJ Live Station - Acceso</title>
    <style>
        body { font-family: '-apple-system', BlinkMacSystemFont, sans-serif; background: #0c0c0e; color: #fff; text-align: center; margin: 0; padding: 20px; }
        .auth-container { max-width: 400px; margin: 8vh auto; background: #16161a; padding: 30px; border-radius: 16px; border: 1px solid #222; box-sizing: border-box; }
        h1 { color: #00ff88; font-size: 1.8rem; margin-bottom: 20px; }
        .tabs { display: flex; margin-bottom: 20px; background: #222; border-radius: 8px; padding: 4px; }
        .tab-btn { flex: 1; padding: 10px; background: none; border: none; color: #888; font-weight: bold; cursor: pointer; border-radius: 6px; }
        .tab-btn.active { background: #00ff88; color: #000; }
        input, select { width: 100%; padding: 12px; margin: 10px 0; border-radius: 8px; border: 1px solid #333; background: #1f1f24; color: #fff; font-size: 15px; box-sizing: border-box; }
        button.submit-btn { width: 100%; padding: 14px; background: #00ff88; color: #000; border: none; border-radius: 8px; font-size: 16px; font-weight: bold; cursor: pointer; margin-top: 15px; }
        .hidden { display: none; }
    </style>
</head>
<body>
    <div class="auth-container">
        <h1>🎧 DJ Live Station</h1>
        <div class="tabs">
            <button id="tabLogin" class="tab-btn active" onclick="switchTab('login')">Ingresar</button>
            <button id="tabRegister" class="tab-btn" onclick="switchTab('register')">Registrarse</button>
        </div>
        <form id="loginForm" onsubmit="handleAuth(event, 'login')">
            <input type="email" id="loginEmail" placeholder="Correo Electrónico" required>
            <input type="password" id="loginPass" placeholder="Contraseña" required>
            <button type="submit" class="submit-btn">Entrar a la Plataforma</button>
        </form>
        <form id="registerForm" class="hidden" onsubmit="handleAuth(event, 'register')">
            <input type="text" id="regUser" placeholder="Nombre de Usuario" required>
            <input type="email" id="regEmail" placeholder="Correo Electrónico" required>
            <input type="password" id="regPass" placeholder="Contraseña" required>
            <select id="regRol" onchange="toggleCodeField()" required>
                <option value="oyente">Quiero ser Oyente</option>
                <option value="dj">Quiero ser DJ</option>
            </select>
            <input type="password" id="djCode" class="hidden" placeholder="Código Maestro de DJ (203040)">
            <button type="submit" class="submit-btn">Crear Cuenta</button>
        </form>
    </div>
    <script>
        function switchTab(type) {
            document.getElementById('tabLogin').classList.toggle('active', type === 'login');
            document.getElementById('tabRegister').classList.toggle('active', type === 'register');
            document.getElementById('loginForm').classList.toggle('hidden', type !== 'login');
            document.getElementById('registerForm').classList.toggle('hidden', type !== 'register');
        }
        function toggleCodeField() {
            document.getElementById('djCode').classList.toggle('hidden', document.getElementById('regRol').value !== 'dj');
        }
        async function handleAuth(event, type) {
            event.preventDefault();
            const payload = type === 'login' ? {
                email: document.getElementById('loginEmail').value,
                pass: document.getElementById('loginPass').value
            } : {
                user: document.getElementById('regUser').value,
                email: document.getElementById('regEmail').value,
                pass: document.getElementById('regPass').value,
                rol: document.getElementById('regRol').value,
                code: document.getElementById('djCode').value
            };
            const res = await fetch('/api/auth/' + type, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                sessionStorage.setItem('token_user', data.user.username);
                window.location.href = data.user.rol === 'dj' ? '/dj' : '/oyente';
            } else { alert("❌ " + data.message); }
        }
    </script>
</body>
</html>
`;

// --- PÁGINA 2: CONSOLA DE CONTROL DEL DJ + CHAT ---
const djHTML = `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Consola DJ - Live Studio</title>
    <style>
        body { font-family: '-apple-system', sans-serif; background: #0c0c0e; color: #fff; margin: 0; padding: 15px; }
        .grid-layout { display: grid; grid-template-columns: 1fr 340px; gap: 15px; max-width: 1200px; margin: 0 auto; }
        @media(max-width: 768px) { .grid-layout { grid-template-columns: 1fr; } }
        .box { background: #16161a; border-radius: 12px; padding: 20px; border: 1px solid #222; box-sizing: border-box; }
        h2, h3 { margin-top: 0; color: #00ff88; }
        input { width: 100%; padding: 12px; margin: 10px 0; border-radius: 8px; border: 1px solid #333; background: #1f1f24; color: #fff; box-sizing: border-box; }
        button { background: #00ff88; color: #000; border: none; padding: 12px; font-weight: bold; border-radius: 8px; cursor: pointer; width: 100%; }
        .request-item { background: #1f1f24; padding: 10px; margin: 8px 0; border-radius: 6px; display: flex; justify-content: space-between; align-items: center; border-left: 4px solid #ffaa00; }
        .btn-acc { background: #00ff88; color: #000; border: none; padding: 5px 10px; border-radius: 4px; font-weight: bold; cursor: pointer; }
        .chat-box { height: 250px; background: #1f1f24; border-radius: 8px; border: 1px solid #333; overflow-y: auto; padding: 10px; margin-bottom: 10px; text-align: left; font-size: 14px; }
        .msg { margin-bottom: 8px; word-break: break-word; }
        .msg .author { color: #00ff88; font-weight: bold; }
        .msg .oyente-author { color: #007bff; font-weight: bold; }
    </style>
</head>
<body>
    <div class="grid-layout">
        <div>
            <div class="box" style="margin-bottom: 15px;">
                <h2>🎛️ Estudio del DJ: <span id="djName"></span></h2>
                <input type="text" id="channelInput" placeholder="Nombre de la Estación / Live">
                <button id="startBtn">🔴 ENTRAR EN VIVO (CONEXIÓN INMEDIATA)</button>
                <p id="statusText" style="margin-top: 10px; color: #888; font-weight: bold;">Estado: Desconectado</p>
            </div>
            
            <div class="box">
                <h3>💬 Chat con tus Oyentes</h3>
                <div id="chatBox" class="chat-box"></div>
                <div style="display: flex; gap: 8px;">
                    <input type="text" id="chatInput" placeholder="Escribe un mensaje en la sala..." style="margin:0;">
                    <button id="sendChatBtn" style="width: 100px;">Enviar</button>
                </div>
            </div>
        </div>

        <div class="box">
            <h3>⏳ Solicitudes de Acceso (<span id="reqCount">0</span>)</h3>
            <div id="requestsList"></div>
        </div>
    </div>

    <script>
        const djUsername = sessionStorage.getItem('token_user') || "DJ";
        document.getElementById('djName').innerText = djUsername;

        const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
        let socket = new WebSocket(protocol + window.location.host);
        
        let peerConnections = {}; 
        let localStream;
        const config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };

        document.getElementById('startBtn').onclick = async () => {
            const channel = document.getElementById('channelInput').value.trim();
            if(!channel) return alert("Por favor escribe el nombre de tu Live antes de arrancar.");

            try {
                localStream = await navigator.mediaDevices.getUserMedia({
                    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, sampleRate: 48000 },
                    video: false
                });

                document.getElementById('startBtn').disabled = true;
                document.getElementById('statusText').innerText = "⚡ TRANSMITIENDO EN VIVO. Estación visible en la lista.";
                document.getElementById('statusText').style.color = "#ff3b30";

                socket.send(JSON.stringify({ type: 'register-dj', canal: channel, nombreDJ: djUsername }));
            } catch(e) { alert("No se pudo acceder al micrófono/audio: " + e.message); }
        };

        socket.onmessage = async (event) => {
            const data = JSON.parse(event.data);

            if (data.type === 'solicitud-de-acceso') {
                const viejo = document.getElementById("req-" + data.oyenteId);
                if(viejo) viejo.remove();

                const list = document.getElementById('requestsList');
                const item = document.createElement('div');
                item.className = "request-item";
                item.id = "req-" + data.oyenteId;
                item.innerHTML = `<span>👤 <b>\${data.username}</b></span><button class="btn-acc" onclick="responderAcceso('\${data.oyenteId}', true)">Aprobar</button>`;
                list.appendChild(item);
                document.getElementById('reqCount').innerText = list.children.length;
            }

            if (data.type === 'oyente-listo-para-audio') {
                if(peerConnections[data.oyenteId]) {
                    peerConnections[data.oyenteId].close();
                }

                const pc = new RTCPeerConnection(config);
                peerConnections[data.oyenteId] = pc;

                localStream.getTracks().forEach(track => {
                    const sender = pc.addTrack(track, localStream);
                    if(sender.track.kind === 'audio') {
                        const params = sender.getParameters();
                        if (params.encodings && params.encodings[0]) {
                            params.encodings[0].priority = "high"; // Da prioridad total a los paquetes de música
                            sender.setParameters(params);
                        }
                    }
                });

                pc.onicecandidate = e => {
                    if (e.candidate) socket.send(JSON.stringify({ type: 'ice', para: data.oyenteId, ice: e.candidate }));
                };

                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                socket.send(JSON.stringify({ type: 'offer', para: data.oyenteId, offer: offer }));
            }

            if (data.type === 'answer' && peerConnections[data.de]) {
                await peerConnections[data.de].setRemoteDescription(new RTCSessionDescription(data.answer));
            }

            if (data.type === 'ice' && peerConnections[data.de]) {
                await peerConnections[data.de].addIceCandidate(new RTCIceCandidate(data.ice)).catch(e=>{});
            }

            if (data.type === 'chat-msg') {
                const box = document.getElementById('chatBox');
                box.innerHTML += `<div class="msg"><span class="oyente-author">\${data.user}:</span> \${data.texto}</div>`;
                box.scrollTop = box.scrollHeight;
            }
            
            if (data.type === 'oyente-desconectado') {
                if(peerConnections[data.oyenteId]) {
                    peerConnections[data.oyenteId].close();
                    delete peerConnections[data.oyenteId];
                }
                const reqEl = document.getElementById("req-" + data.oyenteId);
                if(reqEl) {
                    reqEl.remove();
                    document.getElementById('reqCount').innerText = document.getElementById('requestsList').children.length;
                }
            }
        };

        function responderAcceso(oyenteId, aprobado) {
            socket.send(JSON.stringify({ type: 'respuesta-acceso', oyenteId, aprobado }));
            const el = document.getElementById("req-" + oyenteId);
            if(el) el.remove();
            document.getElementById('reqCount').innerText = document.getElementById('requestsList').children.length;
        }

        function enviarMensaje() {
            const input = document.getElementById('chatInput');
            const texto = input.value.trim();
            if(!texto) return;
            
            socket.send(JSON.stringify({ type: 'enviar-chat', texto: texto, user: djUsername }));
            const box = document.getElementById('chatBox');
            box.innerHTML += `<div class="msg"><span class="author">Yo (DJ):</span> \${texto}</div>`;
            box.scrollTop = box.scrollHeight;
            input.value = "";
        }
        document.getElementById('sendChatBtn').onclick = enviarMensaje;
        document.getElementById('chatInput').onkeypress = (e) => { if(e.key === 'Enter') enviarMensaje(); };
    </script>
</body>
</html>
`;

// --- PÁGINA 3: VISTA DEL OYENTE CON REPRODUCTOR Y CHAT MUTUO ---
const oyenteHTML = `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Oyente - Live Station</title>
    <style>
        body { font-family: '-apple-system', sans-serif; background: #0c0c0e; color: #fff; margin: 0; padding: 15px; text-align: center; }
        .box { max-width: 480px; margin: 15px auto; background: #16161a; padding: 20px; border-radius: 12px; border: 1px solid #333; box-sizing: border-box; }
        .channel-card { background: #1f1f24; padding: 15px; margin: 10px 0; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; text-align: left; }
        button { background: #007bff; color: white; border: none; padding: 10px 20px; font-weight: bold; border-radius: 6px; cursor: pointer; }
        .status { font-size: 15px; font-weight: bold; margin: 15px 0; color: #ffaa00; }
        audio { width: 100%; margin-top: 10px; background: #222; border-radius: 8px; }
        .hidden { display: none; }
        .chat-box { height: 180px; background: #1f1f24; border-radius: 8px; border: 1px solid #333; overflow-y: auto; padding: 10px; margin-bottom: 10px; text-align: left; font-size: 14px; }
        .msg { margin-bottom: 6px; word-break: break-word; }
        .msg .dj-author { color: #00ff88; font-weight: bold; }
        .msg .user-author { color: #007bff; font-weight: bold; }
    </style>
</head>
<body>

    <div id="listaSeccion" class="box">
        <h2>📻 Estaciones al Aire</h2>
        <div id="channelsContainer"><p style="color: #666;">Buscando transmisiones activas...</p></div>
    </div>

    <div id="esperaSeccion" class="box hidden">
        <h3 id="salaTitulo">Solicitando ingreso...</h3>
        <div id="statusText" class="status">Conectando con la cabina del DJ...</div>
        
        <audio id="liveAudio" autoplay playsinline controls style="display:none;"></audio>
        <button id="applePlayBtn" class="hidden" style="background:#00ff88; color:#000; width:100%; font-size:16px; margin-bottom:15px;">▶️ ENTRAR EN VIVO</button>

        <div id="chatArea" class="hidden">
            <h4 style="text-align:left; margin: 10px 0 5px 0; color:#888;">Chat de la Sala</h4>
            <div id="chatBox" class="chat-box"></div>
            <div style="display: flex; gap: 6px;">
                <input type="text" id="chatInput" placeholder="Escribe al DJ y la sala..." style="width:100%; padding:10px; border-radius:6px; background:#222; border:1px solid #444; color:#fff;">
                <button id="sendChatBtn" style="padding: 10px;">Enviar</button>
            </div>
        </div>
    </div>

    <script>
        const myUser = sessionStorage.getItem('token_user') || "Oyente";
        const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
        let socket = new WebSocket(protocol + window.location.host);

        let peerConnection;
        let activeDjId = "";
        const config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };

        socket.onmessage = async (event) => {
            const data = JSON.parse(event.data);

            if (data.type === 'lista-canales') {
                const container = document.getElementById('channelsContainer');
                container.innerHTML = data.canales.length === 0 ? '<p style="color: #666;">No hay estaciones transmitiendo en este momento.</p>' : '';
                data.canales.forEach(c => {
                    const item = document.createElement('div');
                    item.className = "channel-card";
                    item.innerHTML = `<div><b>\${c.nombre}</b><br><span style="font-size:12px;color:#888;">DJ: \${c.dj}</span></div><button onclick="solicitarAcceso('\${c.djId}', '\${c.nombre}')">Sintonizar</button>`;
                    container.appendChild(item);
                });
            }

            if (data.type === 'resultado-acceso') {
                if (data.aprobado) {
                    document.getElementById('statusText').innerText = "⚡ ¡Acceso concedido! Recibiendo flujo de audio...";
                    document.getElementById('statusText').style.color = "#00ff88";
                    document.getElementById('chatArea').classList.remove('hidden'); 
                    socket.send(JSON.stringify({ type: 'oyente-listo-para-audio', djId: activeDjId }));
                } else {
                    document.getElementById('statusText').innerText = "❌ El DJ ha rechazado tu solicitud.";
                    document.getElementById('statusText').style.color = "#ff3b30";
                }
            }

            if (data.type === 'offer') {
                if (peerConnection) peerConnection.close(); // Limpieza para erradicar el bug de carga infinita
                peerConnection = new RTCPeerConnection(config);

                peerConnection.ontrack = e => {
                    const audio = document.getElementById('liveAudio');
                    audio.srcObject = e.streams[0];
                    document.getElementById('applePlayBtn').classList.remove('hidden');
                    document.getElementById('statusText').innerText = "¡Señal de audio lista!";
                };

                peerConnection.onicecandidate = e => {
                    if (e.candidate) socket.send(JSON.stringify({ type: 'ice', para: data.de, ice: e.candidate }));
                };

                await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
                const answer = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answer);
                socket.send(JSON.stringify({ type: 'answer', para: data.de, answer: answer }));
            }

            if (data.type === 'ice' && peerConnection) {
                await peerConnection.addIceCandidate(new RTCIceCandidate(data.ice)).catch(e=>{});
            }

            if (data.type === 'chat-msg') {
                const box = document.getElementById('chatBox');
                const esDJ = data.user.toLowerCase().includes("dj") ? 'dj-author' : 'user-author';
                box.innerHTML += `<div class="msg"><span class="\${esDJ}">\${data.user}:</span> \${data.texto}</div>`;
                box.scrollTop = box.scrollHeight;
            }
        };

        document.getElementById('applePlayBtn').onclick = () => {
            const audio = document.getElementById('liveAudio');
            audio.play().then(() => {
                document.getElementById('applePlayBtn').classList.add('hidden');
                document.getElementById('statusText').innerText = "🎵 Escuchando en Vivo";
                document.getElementById('statusText').style.color = "#00ff88";
            });
        };

        function solicitarAcceso(djId, sala) {
            activeDjId = djId;
            document.getElementById('listaSeccion').classList.add('hidden');
            document.getElementById('salaTitulo').innerText = "Conectado a: " + sala;
            document.getElementById('esperaSeccion').classList.remove('hidden');
            socket.send(JSON.stringify({ type: 'solicitar-acceso', djId, username: myUser }));
        }

        function mandarChat() {
            const input = document.getElementById('chatInput');
            const txt = input.value.trim();
            if(!txt) return;
            socket.send(JSON.stringify({ type: 'enviar-chat', texto: txt, user: myUser, paraDjId: activeDjId }));
            
            const box = document.getElementById('chatBox');
            box.innerHTML += `<div class="msg"><span class="user-author">Yo:</span> \${txt}</div>`;
            box.scrollTop = box.scrollHeight;
            input.value = "";
        }
        document.getElementById('sendChatBtn').onclick = mandarChat;
        document.getElementById('chatInput').onkeypress = (e) => { if(e.key === 'Enter') mandarChat(); };
    </script>
</body>
</html>
`;

// ========================================================
// 2. CONTROLADOR DE RUTAS EXPRESS Y AUTENTICACIÓN LOGISTICA
// ========================================================

app.use(express.json());

app.post('/api/auth/register', (req, res) => {
    const { user, email, pass, rol, code } = req.body;
    if (usuariosDB.find(u => u.email === email)) return res.json({ success: false, message: "Este correo electrónico ya está registrado." });
    if (rol === 'dj' && code !== CODIGO_MAESTRO_DJ) return res.json({ success: false, message: "Código de autorización para DJ inválido." });
    
    const nuevoUsuario = { username: user, email, pass, rol };
    usuariosDB.push(nuevoUsuario);
    res.json({ success: true, user: nuevoUsuario });
});

app.post('/api/auth/login', (req, res) => {
    const { email, pass } = req.body;
    const u = usuariosDB.find(usr => usr.email === email && usr.pass === pass);
    if (!u) return res.json({ success: false, message: "Credenciales de acceso incorrectas." });
    res.json({ success: true, user: u });
});

app.get('/', (req, res) => res.send(indexHTML));
app.get('/dj', (req, res) => res.send(djHTML));
app.get('/oyente', (req, res) => res.send(oyenteHTML));

const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n======================================================`);
    console.log(`⚡ SERVIDOR INICIADO EN PUERTO: ${PORT}`);
    console.log(`======================================================\n`);
});

// ========================================================
// 3. ENRUTADOR DE SEÑAL WEBSOCKET (ALTA DISPONIBILIDAD)
// ========================================================

const wss = new WebSocketServer({ server });

function mandarCanales() {
    const lista = Object.keys(djsActivos).map(id => ({ djId: id, nombre: djsActivos[id].nombreCanal, dj: djsActivos[id].nombreDJ }));
    wss.clients.forEach(c => { if (c.readyState === c.OPEN) c.send(JSON.stringify({ type: 'lista-canales', canales: lista })); });
}

wss.on('connection', (ws) => {
    const wsId = Math.random().toString(36).substring(7);
    setTimeout(() => mandarCanales(), 100);

    ws.on('message', (message) => {
        const data = JSON.parse(message.toString());

        switch (data.type) {
            case 'register-dj':
                djsActivos[wsId] = { ws: ws, nombreCanal: data.canal, nombreDJ: data.nombreDJ, oyentesSockets: {} };
                mandarCanales();
                break;

            case 'solicitar-acceso':
                if (djsActivos[data.djId]) {
                    djsActivos[data.djId].oyentesSockets[wsId] = ws;
                    djsActivos[data.djId].ws.send(JSON.stringify({ type: 'solicitud-de-acceso', oyenteId: wsId, username: data.username }));
                }
                break;

            case 'respuesta-acceso':
                const dj = djsActivos[wsId];
                if (dj && dj.oyentesSockets[data.oyenteId]) {
                    dj.oyentesSockets[data.oyenteId].send(JSON.stringify({ type: 'resultado-acceso', aprobado: data.aprobado }));
                    if (!data.aprobado) delete dj.oyentesSockets[data.oyenteId];
                }
                break;

            case 'oyente-listo-para-audio':
                if (djsActivos[data.djId]) {
                    djsActivos[data.djId].ws.send(JSON.stringify({ type: 'oyente-listo-para-audio', oyenteId: wsId }));
                }
                break;

            case 'enviar-chat':
                if (djsActivos[wsId]) { // El mensaje viene del DJ hacia su sala
                    Object.values(djsActivos[wsId].oyentesSockets).forEach(oWs => {
                        if (oWs.readyState === oWs.OPEN) oWs.send(JSON.stringify({ type: 'chat-msg', user: data.user, texto: data.texto }));
                    });
                } else if (data.paraDjId && djsActivos[data.paraDjId]) { // Viene del oyente, replicar al DJ y a los demás oyentes de su sala
                    djsActivos[data.paraDjId].ws.send(JSON.stringify({ type: 'chat-msg', user: data.user, texto: data.texto }));
                    Object.entries(djsActivos[data.paraDjId].oyentesSockets).forEach(([oId, oWs]) => {
                        if (oWs.readyState === oWs.OPEN && oId !== wsId) {
                            oWs.send(JSON.stringify({ type: 'chat-msg', user: data.user, texto: data.texto }));
                        }
                    });
                }
                break;

            case 'offer':
            case 'answer':
            case 'ice':
                if (data.para && djsActivos[wsId] && djsActivos[wsId].oyentesSockets[data.para]) {
                    djsActivos[wsId].oyentesSockets[data.para].send(JSON.stringify({ ...data, de: wsId }));
                } else if (data.para && djsActivos[data.para]) {
                    djsActivos[data.para].ws.send(JSON.stringify({ ...data, de: wsId }));
                }
                break;
        }
    });

    ws.on('close', () => {
        // SISTEMA AUTOMÁTICO ANTIBUG: Destruye las conexiones colgadas en cuanto el WebSocket pierde señal
        if (djsActivos[wsId]) {
            delete djsActivos[wsId];
            mandarCanales();
        } else {
            Object.keys(djsActivos).forEach(djId => {
                if (djsActivos[djId].oyentesSockets[wsId]) {
                    delete djsActivos[djId].oyentesSockets[wsId];
                    djsActivos[djId].ws.send(JSON.stringify({ type: 'oyente-desconectado', oyenteId: wsId }));
                }
            });
        }
    });
});