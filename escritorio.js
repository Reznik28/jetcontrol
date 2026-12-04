'use strict';
/*
 * JetControl móvil es para el teléfono o la tablet. Si se abre en un computador, en vez de la app se muestra un aviso
 * con un código QR para abrirla en el iPhone. No es una barrera de seguridad (eso lo hacen el usuario y la nube):
 * solo orienta a cada persona a la versión que le corresponde.
 * En desarrollo (localhost) la app se abre igual; agregue ?aviso a la dirección para ver el aviso.
 */
(function () {
  const ua = navigator.userAgent;
  const touch = navigator.maxTouchPoints > 0;
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // el iPad se presenta como Mac
  const mobile = /iPhone|iPod|iPad|Android/i.test(ua) || iPadOS || (touch && window.matchMedia('(pointer: coarse)').matches);
  const dev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]aviso\b/.test(location.search);
  if (mobile || dev) return;

  window.JETCONTROL_SOLO_MOVIL = true;
  const url = location.origin + location.pathname;
  let qr = '';
  try { qr = window.qrSvg ? window.qrSvg(url, 'Código QR para abrir JetControl en el teléfono') : ''; } catch { qr = ''; }
  document.title = 'JetControl · Abrir en el teléfono';
  document.getElementById('app').innerHTML = `<main class="desk">
    <div class="desk-card">
      <div class="desk-brand"><img src="icons/icon-180.png" alt=""><div><b>JetControl</b><span>Versión para teléfono y tablet</span></div></div>
      <h1>Esta versión es para el iPhone</h1>
      <p>Escanee el código con la cámara del iPhone o del iPad para abrir JetControl. Después, en Safari, toque <b>Compartir</b> y <b>Agregar a pantalla de inicio</b>.</p>
      ${qr ? `<div class="desk-qr">${qr}</div>` : ''}
      <p class="desk-url">${url.replace(/[&<>"]/g, '')}</p>
      <p class="desk-foot">En el computador, use la app <b>JetControl</b> de escritorio.</p>
    </div></main>`;
}());
