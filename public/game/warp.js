// Pose l'image plate du jeu sur les faces de jeu, avec la perspective de chaque mur.
// WebGL quand il est là (exact et rapide) ; sinon un maillage de triangles dessiné au canvas 2D.
// Hors des faces, rien n'est dessiné : l'écran reste noir. Écrit en ES5.
(function (root) {
  'use strict';

  var glc = null;
  var gl = null;
  var prog = null;
  var buf = null;
  var tex = null;
  var loc = {};
  var glFailed = false;

  var VS =
    'attribute vec2 aPos;' +
    'uniform vec2 uSize;' +
    'void main() {' +
    '  vec2 c = aPos / uSize * 2.0 - 1.0;' +
    '  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);' +
    '}';

  // Pour chaque pixel de la face : l'homographie inverse donne le point du jeu à afficher.
  var FS =
    '#ifdef GL_FRAGMENT_PRECISION_HIGH\n' +
    'precision highp float;\n' +
    '#else\n' +
    'precision mediump float;\n' +
    '#endif\n' +
    'uniform mat3 uInv;' +
    'uniform vec2 uGame;' +
    'uniform vec2 uBand;' +
    'uniform float uH;' +
    'uniform sampler2D uTex;' +
    'void main() {' +
    '  vec3 g = uInv * vec3(gl_FragCoord.x, uH - gl_FragCoord.y, 1.0);' +
    '  vec2 q = g.xy / g.z;' +
    '  if (g.z <= 0.0 || q.x < uBand.x - 0.5 || q.x > uBand.y + 0.5 || q.y < -0.5 || q.y > uGame.y + 0.5) discard;' +
    '  gl_FragColor = texture2D(uTex, clamp(q / uGame, 0.0, 1.0));' +
    '}';

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function initGl() {
    if (gl || glFailed) return !!gl;
    try {
      glc = document.createElement('canvas');
      var opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
      gl = glc.getContext('webgl', opts) || glc.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('pas de WebGL');
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      ['aPos', 'uSize', 'uInv', 'uGame', 'uBand', 'uH', 'uTex'].forEach(function (n) {
        loc[n] = n.charAt(0) === 'a' ? gl.getAttribLocation(prog, n) : gl.getUniformLocation(prog, n);
      });
      buf = gl.createBuffer();
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return true;
    } catch (e) {
      glFailed = true;
      gl = null;
      return false;
    }
  }

  // Matrice 3 × 3 en ligne → tableau par colonnes, comme WebGL l'attend.
  function colMajor(m) {
    return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  }

  function drawGl(ctx, src, fr, dpr) {
    var cw = Math.round(fr.W * dpr);
    var ch = Math.round(fr.H * dpr);
    if (glc.width !== cw || glc.height !== ch) {
      glc.width = cw;
      glc.height = ch;
    }
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform2f(loc.uSize, cw, ch);
    gl.uniform1f(loc.uH, ch);
    gl.uniform2f(loc.uGame, fr.GW, fr.GH);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 2, gl.FLOAT, false, 0, 0);
    for (var i = 0; i < fr.faces.length; i++) {
      var f = fr.faces[i];
      var q = f.quad;
      var v = [];
      [0, 1, 2, 0, 2, 3].forEach(function (k) { v.push(q[k][0] * dpr, q[k][1] * dpr); });
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STREAM_DRAW);
      // Pixels de l'écran (× dpr) → pixels du jeu.
      var m = f.Hinv;
      var inv = [m[0] / dpr, m[1] / dpr, m[2], m[3] / dpr, m[4] / dpr, m[5], m[6] / dpr, m[7] / dpr, m[8]];
      gl.uniformMatrix3fv(loc.uInv, false, colMajor(inv));
      gl.uniform2f(loc.uBand, f.gx, f.gx + f.gw);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(glc, 0, 0);
    ctx.restore();
  }

  // Secours sans WebGL : chaque face découpée en petits triangles, chacun posé par une transformation affine.
  function drawTriangle(ctx, img, s, d) {
    var x0 = s[0][0], y0 = s[0][1], x1 = s[1][0], y1 = s[1][1], x2 = s[2][0], y2 = s[2][1];
    var den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (!den) return;
    var a = ((d[1][0] - d[0][0]) * (y2 - y0) - (d[2][0] - d[0][0]) * (y1 - y0)) / den;
    var b = ((d[1][1] - d[0][1]) * (y2 - y0) - (d[2][1] - d[0][1]) * (y1 - y0)) / den;
    var c = ((d[2][0] - d[0][0]) * (x1 - x0) - (d[1][0] - d[0][0]) * (x2 - x0)) / den;
    var e = ((d[2][1] - d[0][1]) * (x1 - x0) - (d[1][1] - d[0][1]) * (x2 - x0)) / den;
    var tx = d[0][0] - a * x0 - c * y0;
    var ty = d[0][1] - b * x0 - e * y0;
    // Triangle de destination un peu agrandi, pour cacher les fines coutures entre triangles.
    var mx = (d[0][0] + d[1][0] + d[2][0]) / 3;
    var my = (d[0][1] + d[1][1] + d[2][1]) / 3;
    ctx.save();
    ctx.beginPath();
    for (var i = 0; i < 3; i++) {
      var px = d[i][0] + (d[i][0] - mx) * 0.02 + (d[i][0] > mx ? 0.4 : -0.4);
      var py = d[i][1] + (d[i][1] - my) * 0.02 + (d[i][1] > my ? 0.4 : -0.4);
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, e, tx, ty);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  function drawMesh(ctx, src, fr, dpr) {
    var N = 8;
    var sx = src.width / fr.GW;
    var sy = src.height / fr.GH;
    for (var k = 0; k < fr.faces.length; k++) {
      var f = fr.faces[k];
      for (var i = 0; i < N; i++) {
        for (var j = 0; j < N; j++) {
          var gx0 = f.gx + (f.gw * i) / N;
          var gx1 = f.gx + (f.gw * (i + 1)) / N;
          var gy0 = (fr.GH * j) / N;
          var gy1 = (fr.GH * (j + 1)) / N;
          var g = [[gx0, gy0], [gx1, gy0], [gx1, gy1], [gx0, gy1]];
          var s = g.map(function (p) { return [p[0] * sx, p[1] * sy]; });
          var d = g.map(function (p) { return FRAME.apply(f.H, p[0], p[1]); });
          drawTriangle(ctx, src, [s[0], s[1], s[2]], [d[0], d[1], d[2]]);
          drawTriangle(ctx, src, [s[0], s[2], s[3]], [d[0], d[2], d[3]]);
        }
      }
    }
  }

  var WARP = {
    // ctx : contexte de l'écran, à l'échelle des pixels CSS ; src : canvas du jeu (GW × GH × dpr).
    draw: function (ctx, src, fr, dpr) {
      if (initGl() && !gl.isContextLost()) {
        try {
          drawGl(ctx, src, fr, dpr);
          return 'webgl';
        } catch (e) {
          glFailed = true;
          gl = null;
        }
      }
      drawMesh(ctx, src, fr, dpr);
      return 'mesh';
    },
    // Pour les essais : forcer le dessin de secours.
    disableGl: function () {
      glFailed = true;
      gl = null;
    }
  };

  root.WARP = WARP;
})(this);
