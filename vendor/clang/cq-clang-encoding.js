
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JudgeEncoding = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var reverse = null, decoder = null;
  function limited(message) {
    var error = new Error(message);
    error.code = 'encoding_unsupported'; error.phase = 'encoding';
    return error;
  }
  function gbkDecoder() {
    if (!decoder) {
      try { decoder = new TextDecoder('gbk', {fatal:true}); }
      catch (_) { throw limited('当前浏览器缺少 GBK 编解码支持。'); }
    }
    return decoder;
  }
  function table() {
    if (reverse) return reverse;
    var map = new Map(), dec = gbkDecoder();
    for (var b = 0; b < 128; b++) map.set(String.fromCharCode(b), [b]);
    
    if (dec.decode(new Uint8Array([0x80])) === '\u20ac') map.set('\u20ac', [0x80]);
    var pair = new Uint8Array(2);
    for (var lead = 0x81; lead <= 0xfe; lead++) {
      pair[0] = lead;
      for (var trail = 0x40; trail <= 0xfe; trail++) {
        if (trail === 0x7f) continue;
        pair[1] = trail;
        var ch;
        try { ch = dec.decode(pair); } catch (_) { continue; }
        if (Array.from(ch).length === 1 && !map.has(ch)) map.set(ch, [lead, trail]);
      }
    }
    reverse = map;
    return map;
  }
  function encode(text) {
    var map = table(), bytes = [];
    for (var ch of String(text)) {
      var entry = map.get(ch);
      if (!entry) throw limited('GBK 无法表示字符 U+' + ch.codePointAt(0).toString(16).toUpperCase() + '，本次未完成运行验证。');
      for (var b of entry) bytes.push(b);
    }
    return new Uint8Array(bytes);
  }
  function decode(bytes) {
    try { return gbkDecoder().decode(bytes); }
    catch (error) {
      if (error.code === 'encoding_unsupported') throw error;
      throw limited('程序输出含不完整或无效的 GBK 字节，本次未完成文本比对。');
    }
  }
  function questionEncoding(q) {
    if (!q) return 'utf-8';
    var explicit = q.quirks && q.quirks.executionEncoding;
    if (explicit === 'gbk' || explicit === 'utf-8') return explicit;
    var key = q.key || q.id;
    return /^(?:2016-[CD]卷#x2|2016-[CD]卷 第2问 第2题)$/.test(key || '') ? 'gbk' : 'utf-8';
  }
  function octal(text) {
    return Array.from(encode(text), function (b) { return '\\' + b.toString(8).padStart(3, '0'); }).join('');
  }

  function source(text) {
    var src = String(text), out = '', i = 0;
    while (i < src.length) {
      if (src.slice(i, i + 2) === '/*') {
        var end = src.indexOf('*/', i + 2);
        end = end < 0 ? src.length : end + 2;
        out += src.slice(i, end); i = end; continue;
      }
      if (src.slice(i, i + 2) === '//') {
        var j = i + 2;
        while (j < src.length) {
          if (src[j] === '\\' && /^\r?\n/.test(src.slice(j + 1))) {
            j += src[j + 1] === '\r' ? 3 : 2; continue;
          }
          if (src[j] === '\n') break;
          j++;
        }
        out += src.slice(i, j); i = j; continue;
      }
      var quote = src[i];
      if (quote !== '"' && quote !== "'") { out += src[i++]; continue; }
      var prefix = /(?:^|[^\w])(?:u8|u|U|L)$/.test(src.slice(Math.max(0, i - 4), i));
      out += quote; i++;
      while (i < src.length) {
        var ch = src[i];
        if (ch === quote) { out += ch; i++; break; }
        if (ch === '\\') {
          var universal = /^\\(?:u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))/.exec(src.slice(i));
          if (universal) {
            var cp = parseInt(universal[1] || universal[2], 16);
            if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw limited('无效的 C 通用字符转义。');
            if (prefix) throw limited('此题 GBK 模式暂不支持宽字符或 u8 字面量。');
            
            if (cp < 0xa0) { out += universal[0]; i += universal[0].length; continue; }
            out += octal(String.fromCodePoint(cp)); i += universal[0].length; continue;
          }
          
          out += ch; i++;
          if (i < src.length) { out += src[i++]; }
          continue;
        }
        if (ch.charCodeAt(0) > 127) {
          if (prefix) throw limited('此题 GBK 模式暂不支持宽字符或 u8 字面量。');
          var point = String.fromCodePoint(src.codePointAt(i));
          out += octal(point); i += point.length;
        } else { out += ch; i++; }
      }
    }
    return out;
  }
  return {encode:encode, decode:decode, source:source, questionEncoding:questionEncoding};
});
