import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors, Shadows } from '../theme/colors';
import { useLanguage } from '../context/LanguageContext';

// Bộ nhớ đệm data URL cho font icon & hình ảnh để chụp tức thì từ lần thứ 2
const resourceDataUrlCache = new Map<string, string>();

async function fetchAsDataUrl(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url;
  const absUrl = new URL(url, window.location.href).href;
  const cached = resourceDataUrlCache.get(absUrl);
  if (cached) return cached;

  try {
    const res = await fetch(absUrl, { cache: 'force-cache' });
    if (!res.ok) return url;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || url));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    resourceDataUrlCache.set(absUrl, dataUrl);
    return dataUrl;
  } catch {
    return url;
  }
}

async function inlineCssUrlString(cssValue: string): Promise<string> {
  if (!cssValue || !cssValue.includes('url(')) return cssValue;
  const urlRegex = /url\((['"]?)([^'")]+)\1\)/g;
  const matches = Array.from(cssValue.matchAll(urlRegex));
  const uniqueUrls = Array.from(
    new Set(
      matches
        .map((m) => m[2])
        .filter((u) => u && !u.startsWith('data:') && !u.startsWith('#'))
    )
  );
  if (uniqueUrls.length === 0) return cssValue;

  const replacements = new Map<string, string>();
  await Promise.all(
    uniqueUrls.map(async (u) => {
      const inlined = await fetchAsDataUrl(u);
      replacements.set(u, inlined);
    })
  );

  return cssValue.replace(urlRegex, (full, _quote, rawUrl) => {
    const rep = replacements.get(rawUrl);
    return rep ? `url("${rep}")` : full;
  });
}

async function collectInlinedCss(): Promise<string> {
  let rawCss = '';
  const sheets = Array.from(document.styleSheets);
  for (const sheet of sheets) {
    try {
      const rules = Array.from(sheet.cssRules || []);
      for (const rule of rules) {
        rawCss += rule.cssText + '\n';
      }
    } catch {
      // Bỏ qua stylesheet khác domain nếu có
    }
  }

  const inlinedCss = await inlineCssUrlString(rawCss);
  return (
    inlinedCss +
    `\n*::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }\n* { scrollbar-width: none !important; }\n`
  );
}

async function inlineCloneMedia(sourceRoot: HTMLElement, cloneRoot: HTMLElement): Promise<void> {
  // 1. Đồng bộ giá trị thực tế của các ô <input> / <textarea> (khi 2 cây DOM còn khớp 1-1 tuyệt đối)
  const srcInputs = Array.from(sourceRoot.querySelectorAll('input, textarea'));
  const dstInputs = Array.from(cloneRoot.querySelectorAll('input, textarea'));
  srcInputs.forEach((srcEl, i) => {
    const dstEl = dstInputs[i] as HTMLInputElement | HTMLTextAreaElement | undefined;
    if (!dstEl) return;
    if (srcEl instanceof HTMLInputElement) {
      dstEl.setAttribute('value', srcEl.value);
      if (srcEl.checked) dstEl.setAttribute('checked', 'checked');
    } else if (srcEl instanceof HTMLTextAreaElement) {
      dstEl.textContent = srcEl.value;
    }
  });

  // 2. Đồng bộ vị trí cuộn (scrollTop / scrollLeft) và inline background-image cho React Native Web <Image>
  const srcAll = [sourceRoot, ...Array.from(sourceRoot.querySelectorAll('*'))];
  const dstAll = [cloneRoot, ...Array.from(cloneRoot.querySelectorAll('*'))];

  const bgTasks: Promise<void>[] = [];
  const scrollPairs: Array<{ dstEl: HTMLElement; top: number; left: number }> = [];

  srcAll.forEach((el, idx) => {
    const htmlEl = el as HTMLElement;
    const dstEl = dstAll[idx] as HTMLElement | undefined;
    if (!dstEl) return;

    if (dstEl.style && dstEl.style.backgroundImage && dstEl.style.backgroundImage.includes('url(')) {
      bgTasks.push(
        inlineCssUrlString(dstEl.style.backgroundImage).then((inlinedBg) => {
          dstEl.style.backgroundImage = inlinedBg;
        })
      );
    }

    if (htmlEl.scrollTop > 0 || htmlEl.scrollLeft > 0) {
      scrollPairs.push({
        dstEl,
        top: htmlEl.scrollTop,
        left: htmlEl.scrollLeft,
      });
    }
  });

  // Dịch chuyển nội dung cuộn đúng 1 lần, không nhân bản phần tử con
  scrollPairs.forEach(({ dstEl, top, left }) => {
    const innerWrap = document.createElement('div');
    while (dstEl.firstChild) {
      innerWrap.appendChild(dstEl.firstChild);
    }
    innerWrap.style.transform = `translate(${-left}px, ${-top}px)`;
    innerWrap.style.width = '100%';
    dstEl.style.overflow = 'hidden';
    dstEl.scrollTop = 0;
    dstEl.scrollLeft = 0;
    dstEl.appendChild(innerWrap);
  });

  await Promise.all(bgTasks);

  // 3. Nhúng mọi thẻ <img> sang base64 data URI
  const imgs = Array.from(cloneRoot.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src');
      if (src && !src.startsWith('data:')) {
        const dataUrl = await fetchAsDataUrl(src);
        img.setAttribute('src', dataUrl);
      }
    })
  );

  // 4. Chuyển <canvas> (nếu có) thành <img>
  const srcCanvases = Array.from(sourceRoot.querySelectorAll('canvas'));
  const dstCanvases = Array.from(cloneRoot.querySelectorAll('canvas'));
  srcCanvases.forEach((c, idx) => {
    const dstC = dstCanvases[idx];
    if (!dstC || !dstC.parentNode) return;
    try {
      const img = document.createElement('img');
      img.src = c.toDataURL('image/png');
      img.style.width = `${c.clientWidth || c.width}px`;
      img.style.height = `${c.clientHeight || c.height}px`;
      dstC.parentNode.replaceChild(img, dstC);
    } catch {}
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function detectActiveScreenSlug(root: HTMLElement): string {
  const titleMap: Record<string, string> = {
    Dashboard: 'overview',
    HeartRate: 'heart-rate',
    Sport: 'sport',
    Statistics: 'statistics',
    Settings: 'settings',
    Login: 'login',
    Register: 'register',
  };
  const byTitle = titleMap[(document.title || '').trim()];
  if (byTitle) return byTitle;

  const text = (root.innerText || '').slice(0, 260);
  if (/Today Overview|Tổng quan hôm nay/i.test(text)) return 'overview';
  if (/Health Vitals Monitor|Theo dõi sức khỏe/i.test(text)) return 'heart-rate';
  if (/Sports & Workouts|Thể thao & Luyện tập/i.test(text)) return 'sport';
  if (/Measurement History|Lịch sử đo|Avg today|Trung bình/i.test(text)) return 'statistics';
  if (/System settings|Cài đặt hệ thống|Thông tin cơ bản|Basic Info/i.test(text)) return 'settings';
  if (/Đăng nhập|Sign In|Login/i.test(text)) return 'login';
  return 'screen';
}

function detectTopStatusBarBg(activeText: string): string {
  if (/Thông tin cơ bản|Basic Info|Về chúng tôi|About Us|Chính sách|Kiến thức/i.test(activeText)) {
    return '#FFFFFF';
  }
  return '#F8FAFC';
}

async function renderAppRootToImage(
  screenW: number,
  screenH: number
): Promise<{ img: HTMLImageElement; slug: string; topBg: string }> {
  const root = document.getElementById('root') as HTMLElement | null;
  if (!root) {
    throw new Error('Không tìm thấy phần tử gốc #root');
  }

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const docEl = document.documentElement;
  const prevRootCss = root.style.cssText;
  const origInnerW = window.innerWidth;
  const origInnerH = window.innerHeight;
  const origClientW = docEl.clientWidth;
  const origClientH = docEl.clientHeight;
  const needViewportResize = Math.abs(origInnerW - screenW) > 2 || Math.abs(origInnerH - screenH) > 2;

  try {
    if (needViewportResize) {
      try {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: screenW });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: screenH });
        Object.defineProperty(docEl, 'clientWidth', { configurable: true, value: screenW });
        Object.defineProperty(docEl, 'clientHeight', { configurable: true, value: screenH });
      } catch {}
      root.style.width = `${screenW}px`;
      root.style.height = `${screenH}px`;
      root.style.maxWidth = `${screenW}px`;
      root.style.maxHeight = `${screenH}px`;
      root.style.flex = 'none';
      window.dispatchEvent(new Event('resize'));
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    }

    const slug = detectActiveScreenSlug(root);
    const cssText = await collectInlinedCss();

    // 1. Nhân bản #root và đồng bộ media/scroll TRƯỚC KHI xoá nút chụp để khớp chỉ số node 1-1
    const clone = root.cloneNode(true) as HTMLElement;
    await inlineCloneMedia(root, clone);

    // 2. Xoá nút chụp, thông báo nổi, thẻ noscript và các tab ẩn (aria-hidden="true")
    clone
      .querySelectorAll(
        '#prowatch-mockup-capture-overlay, [data-mockup-ignore="true"], [aria-hidden="true"], noscript'
      )
      .forEach((el) => el.remove());

    clone.style.width = `${screenW}px`;
    clone.style.height = `${screenH}px`;
    clone.style.maxWidth = `${screenW}px`;
    clone.style.maxHeight = `${screenH}px`;
    clone.style.display = 'flex';
    clone.style.flexDirection = 'column';
    clone.style.overflow = 'hidden';
    clone.style.margin = '0';

    // 3. Chỉ lấy đúng lớp Modal Portal đang hiển thị thực sự của React Native Web (thẻ DIV có kích thước > 0), bỏ qua <noscript> và extension trình duyệt
    const activeSrcPortals = Array.from(document.body.children).filter((child) => {
      if (!(child instanceof HTMLDivElement)) return false;
      if (child.id === 'root' || child.id === 'prowatch-mockup-capture-overlay') return false;
      if (child.getAttribute('aria-hidden') === 'true') return false;
      const cs = window.getComputedStyle(child);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const rect = child.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return false;
      return Boolean(child.querySelector('[role="dialog"], [aria-modal="true"]')) || cs.position === 'fixed';
    }) as HTMLElement[];

    const modalPortals: HTMLElement[] = activeSrcPortals.map(
      (srcPortal) => srcPortal.cloneNode(true) as HTMLElement
    );

    await Promise.all(
      modalPortals.map(async (pClone, idx) => {
        const srcPortal = activeSrcPortals[idx];
        if (srcPortal) {
          await inlineCloneMedia(srcPortal, pClone);
        }
        pClone.querySelectorAll('noscript, [data-mockup-ignore="true"]').forEach((el) => el.remove());
        pClone.style.position = 'absolute';
        pClone.style.inset = '0';
        pClone.style.width = `${screenW}px`;
        pClone.style.height = `${screenH}px`;
        pClone.style.overflow = 'hidden';
      })
    );

    const visibleSummaryText =
      modalPortals.length > 0
        ? modalPortals.map((m) => m.innerText).join(' ').slice(0, 140)
        : (clone.innerText || '').slice(0, 140);
    const topBg = detectTopStatusBarBg(visibleSummaryText);

    const svgNS = 'http://www.w3.org/2000/svg';
    const xhtmlNS = 'http://www.w3.org/1999/xhtml';

    const svgEl = document.createElementNS(svgNS, 'svg');
    svgEl.setAttribute('xmlns', svgNS);
    svgEl.setAttribute('width', String(screenW));
    svgEl.setAttribute('height', String(screenH));
    svgEl.setAttribute('viewBox', `0 0 ${screenW} ${screenH}`);

    const styleEl = document.createElementNS(svgNS, 'style');
    styleEl.textContent = cssText;
    svgEl.appendChild(styleEl);

    const foreignObj = document.createElementNS(svgNS, 'foreignObject');
    foreignObj.setAttribute('x', '0');
    foreignObj.setAttribute('y', '0');
    foreignObj.setAttribute('width', String(screenW));
    foreignObj.setAttribute('height', String(screenH));

    const wrapperDiv = document.createElementNS(xhtmlNS, 'div');
    wrapperDiv.setAttribute('xmlns', xhtmlNS);
    wrapperDiv.style.position = 'relative';
    wrapperDiv.style.width = `${screenW}px`;
    wrapperDiv.style.height = `${screenH}px`;
    wrapperDiv.style.overflow = 'hidden';
    wrapperDiv.style.display = 'flex';
    wrapperDiv.appendChild(clone);
    modalPortals.forEach((p) => wrapperDiv.appendChild(p));

    foreignObj.appendChild(wrapperDiv);
    svgEl.appendChild(foreignObj);

    const serialized = new XMLSerializer().serializeToString(svgEl);
    const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);

    const renderedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = (e) => reject(e);
      image.src = svgDataUrl;
    });

    return { img: renderedImg, slug, topBg };
  } finally {
    if (needViewportResize) {
      try {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerW });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerH });
        Object.defineProperty(docEl, 'clientWidth', { configurable: true, value: origClientW });
        Object.defineProperty(docEl, 'clientHeight', { configurable: true, value: origClientH });
      } catch {}
      root.style.cssText = prevRootCss;
      window.dispatchEvent(new Event('resize'));
    }
  }
}

async function generateTransparentPhoneMockupPng(): Promise<{ dataUrl: string; filename: string }> {
  const SCALE = 2; // Độ phân giải Retina 2x sắc nét
  const SCREEN_W = 393;
  const STATUS_H = 50;
  const APP_H = 794;
  const HOME_H = 20;
  const SCREEN_H = STATUS_H + APP_H + HOME_H; // 864
  const BEZEL = 10;
  const RIM = 4;
  const CHASSIS_W = SCREEN_W + (BEZEL + RIM) * 2; // 421
  const CHASSIS_H = SCREEN_H + (BEZEL + RIM) * 2; // 892

  const PAD_X = 36;
  const PAD_TOP = 26;
  const PAD_BOTTOM = 44;
  const CANVAS_W = CHASSIS_W + PAD_X * 2; // 493 (986px @2x)
  const CANVAS_H = CHASSIS_H + PAD_TOP + PAD_BOTTOM; // 962 (1924px @2x)

  const { img: appImg, slug, topBg } = await renderAppRootToImage(SCREEN_W, APP_H);

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W * SCALE;
  canvas.height = CANVAS_H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không khởi tạo được Canvas 2D');
  }

  // Nền hoàn toàn trong suốt (xoá bỏ nền xanh)
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(SCALE, SCALE);

  const cx = PAD_X;
  const cy = PAD_TOP;

  // 1. Nút cứng hai bên cạnh sườn (Action, Volume Up/Down, Power)
  const btnGrad = ctx.createLinearGradient(0, cy + 130, 0, cy + 320);
  btnGrad.addColorStop(0, '#94A3B8');
  btnGrad.addColorStop(0.5, '#475569');
  btnGrad.addColorStop(1, '#334155');
  ctx.fillStyle = btnGrad;

  drawRoundedRectPath(ctx, cx - 3, cy + 136, 6, 28, 2.2);
  ctx.fill();
  drawRoundedRectPath(ctx, cx - 3, cy + 186, 6, 56, 2.2);
  ctx.fill();
  drawRoundedRectPath(ctx, cx - 3, cy + 254, 6, 56, 2.2);
  ctx.fill();

  drawRoundedRectPath(ctx, cx + CHASSIS_W - 3, cy + 206, 6, 84, 2.2);
  ctx.fill();

  // 2. Vỏ khung Titanium kèm đổ bóng mềm trên nền trong suốt
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.26)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 12;

  const rimGrad = ctx.createLinearGradient(cx, cy, cx + CHASSIS_W, cy + CHASSIS_H);
  rimGrad.addColorStop(0, '#CBD5E1');
  rimGrad.addColorStop(0.25, '#94A3B8');
  rimGrad.addColorStop(0.5, '#64748B');
  rimGrad.addColorStop(0.78, '#94A3B8');
  rimGrad.addColorStop(1, '#CBD5E1');

  drawRoundedRectPath(ctx, cx, cy, CHASSIS_W, CHASSIS_H, 64);
  ctx.fillStyle = rimGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, cx, cy, CHASSIS_W, CHASSIS_H, 64);
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawRoundedRectPath(ctx, cx + 1.4, cy + 1.4, CHASSIS_W - 2.8, CHASSIS_H - 2.8, 62.6);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Vạch ăng-ten tinh tế trên khung Titanium
  ctx.fillStyle = 'rgba(71, 85, 105, 0.55)';
  ctx.fillRect(cx, cy + 88, RIM, 5);
  ctx.fillRect(cx + CHASSIS_W - RIM, cy + 88, RIM, 5);
  ctx.fillRect(cx, cy + CHASSIS_H - 93, RIM, 5);
  ctx.fillRect(cx + CHASSIS_W - RIM, cy + CHASSIS_H - 93, RIM, 5);

  // 3. Viền đen màn hình (Bezel)
  const bx = cx + RIM;
  const by = cy + RIM;
  const bw = CHASSIS_W - RIM * 2;
  const bh = CHASSIS_H - RIM * 2;

  drawRoundedRectPath(ctx, bx, by, bw, bh, 60);
  ctx.fillStyle = '#090B10';
  ctx.fill();

  drawRoundedRectPath(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 59.5);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 4. Vùng màn hình hiển thị (Clip bo góc 50px)
  const sx = bx + BEZEL;
  const sy = by + BEZEL;

  ctx.save();
  drawRoundedRectPath(ctx, sx, sy, SCREEN_W, SCREEN_H, 50);
  ctx.clip();

  // Nền Status Bar phía trên
  ctx.fillStyle = topBg;
  ctx.fillRect(sx, sy, SCREEN_W, STATUS_H);

  // Vẽ giao diện thực tế của ứng dụng ProWatch
  ctx.drawImage(appImg, sx, sy + STATUS_H, SCREEN_W, APP_H);

  // Thanh Home Indicator phía dưới
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(sx, sy + STATUS_H + APP_H, SCREEN_W, HOME_H);
  drawRoundedRectPath(ctx, sx + (SCREEN_W - 138) / 2, sy + STATUS_H + APP_H + 7.5, 138, 5, 2.5);
  ctx.fillStyle = '#0F172A';
  ctx.fill();

  // 5. Vẽ thanh trạng thái iOS (9:41 + Dynamic Island + Sóng / Wi-Fi / Pin)
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 15.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('9:41', sx + 30, sy + 29);

  // Dynamic Island
  const diW = 122;
  const diH = 35;
  const diX = sx + (SCREEN_W - diW) / 2;
  const diY = sy + 11;
  drawRoundedRectPath(ctx, diX, diY, diW, diH, 17.5);
  ctx.fillStyle = '#020204';
  ctx.fill();

  // Ống kính camera TrueDepth thực tế (tối chìm, phủ lớp chống phản xạ tím than dịu nhẹ)
  const lensCx = diX + diW - 18;
  const lensCy = diY + diH / 2;

  ctx.save();
  // Vành khung viền chìm ngoài cùng
  ctx.beginPath();
  ctx.arc(lensCx, lensCy, 6.2, 0, Math.PI * 2);
  ctx.fillStyle = '#0B0B11';
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 44, 62, 0.45)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Khoang rãnh tối bao quanh thấu kính
  ctx.beginPath();
  ctx.arc(lensCx, lensCy, 4.9, 0, Math.PI * 2);
  ctx.fillStyle = '#040407';
  ctx.fill();

  // Thấu kính quang học phủ AR tím-xanh đậm dịu mắt
  const lensGrad = ctx.createRadialGradient(lensCx, lensCy, 0.6, lensCx, lensCy, 3.6);
  lensGrad.addColorStop(0, '#090912');
  lensGrad.addColorStop(0.45, '#252246');
  lensGrad.addColorStop(0.78, '#1B1E38');
  lensGrad.addColorStop(1, '#08080E');
  ctx.beginPath();
  ctx.arc(lensCx, lensCy, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = lensGrad;
  ctx.fill();

  // Hai điểm phản xạ ánh tím mờ hai bên tâm thấu kính (chuẩn ống kính iPhone thật)
  ctx.beginPath();
  ctx.arc(lensCx - 1.25, lensCy - 0.2, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(124, 126, 196, 0.34)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(lensCx + 1.25, lensCy + 0.25, 0.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(105, 114, 184, 0.28)';
  ctx.fill();

  // Tâm khẩu độ tối ở chính giữa
  ctx.beginPath();
  ctx.arc(lensCx, lensCy, 0.95, 0, Math.PI * 2);
  ctx.fillStyle = '#05050A';
  ctx.fill();
  ctx.restore();

  // Cụm icon góc phải: Sóng di động + Wi-Fi + Pin
  const iconRightBase = sx + SCREEN_W - 26;
  const iconCenterY = sy + 28.5;

  const batX = iconRightBase - 24;
  const batY = iconCenterY - 5.5;
  ctx.save();
  drawRoundedRectPath(ctx, batX, batY, 21, 11, 3);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  drawRoundedRectPath(ctx, batX + 2, batY + 2, 17, 7, 1.6);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  drawRoundedRectPath(ctx, batX + 22, batY + 3.5, 1.6, 4, 0.8);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fill();
  ctx.restore();

  const wifiCx = batX - 13;
  const wifiBottomY = iconCenterY + 4.5;
  ctx.save();
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(wifiCx, wifiBottomY - 1, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(wifiCx, wifiBottomY, 4.6, -Math.PI * 0.76, -Math.PI * 0.24);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(wifiCx, wifiBottomY + 0.5, 8.2, -Math.PI * 0.76, -Math.PI * 0.24);
  ctx.stroke();
  ctx.restore();

  const sigX = wifiCx - 26;
  const sigBottomY = iconCenterY + 5;
  const barHeights = [4, 6, 8.5, 11];
  ctx.fillStyle = '#0F172A';
  barHeights.forEach((bhVal, i) => {
    drawRoundedRectPath(ctx, sigX + i * 4.2, sigBottomY - bhVal, 2.8, bhVal, 1);
    ctx.fill();
  });

  ctx.restore();

  const now = new Date();
  const ts =
    `${now.getFullYear()}` +
    `${String(now.getMonth() + 1).padStart(2, '0')}` +
    `${String(now.getDate()).padStart(2, '0')}-` +
    `${String(now.getHours()).padStart(2, '0')}` +
    `${String(now.getMinutes()).padStart(2, '0')}` +
    `${String(now.getSeconds()).padStart(2, '0')}`;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    filename: `prowatch-${slug}-${ts}.png`,
  };
}

export const MockupCaptureButton: React.FC = () => {
  const { t } = useLanguage();
  const [isCapturing, setIsCapturing] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Khoá đồng bộ tức thì (mutex) + chống bấm đúp tạo file trùng (duplicate)
  const capturingLockRef = useRef(false);
  const lastDoneTimeRef = useRef(0);
  const toastTimerRef = useRef<any>(null);

  const showToast = useCallback((ok: boolean, text: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMsg({ ok, text });
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 3000);
  }, []);

  const handleCapture = useCallback(async () => {
    if (Platform.OS !== 'web') return;
    const now = Date.now();
    if (capturingLockRef.current || now - lastDoneTimeRef.current < 900) {
      return;
    }

    capturingLockRef.current = true;
    setIsCapturing(true);

    try {
      const { dataUrl, filename } = await generateTransparentPhoneMockupPng();

      let savedToFolder = false;
      try {
        const res = await fetch('/__save-view-app', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename, dataUrl }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.success) {
            savedToFolder = true;
            showToast(
              true,
              t(
                `Đã lưu ảnh nền trong suốt vào ${json.savedPath}`,
                `Saved transparent mockup to ${json.savedPath}`
              )
            );
          }
        }
      } catch {
        // Fallback tải xuống trình duyệt nếu không chạy qua Metro dev server
      }

      if (!savedToFolder) {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast(true, t(`Đã tải xuống ${filename}`, `Downloaded ${filename}`));
      }
    } catch (err: any) {
      showToast(
        false,
        err?.message || t('Không thể chụp giao diện', 'Failed to capture screen')
      );
    } finally {
      lastDoneTimeRef.current = Date.now();
      capturingLockRef.current = false;
      setIsCapturing(false);
    }
  }, [showToast, t]);

  // Tuyệt đối KHÔNG hiển thị trên App di động (Android APK / iOS) và KHÔNG hiển thị trên bản build Production
  const isDevWeb =
    Platform.OS === 'web' && (typeof __DEV__ !== 'undefined' ? __DEV__ : false);

  if (!isDevWeb) {
    return null;
  }

  const ignoreProps: any = { dataSet: { mockupIgnore: 'true' } };

  return (
    <View
      nativeID="prowatch-mockup-capture-overlay"
      {...ignoreProps}
      style={styles.overlayRoot}
      pointerEvents="box-none"
    >
      {toastMsg && (
        <View
          style={[
            styles.toastBanner,
            toastMsg.ok ? styles.toastSuccess : styles.toastError,
            Shadows.md,
          ]}
        >
          <MaterialCommunityIcons
            name={toastMsg.ok ? 'check-circle' : 'alert-circle'}
            size={16}
            color="#FFFFFF"
          />
          <Text allowFontScaling={false} style={styles.toastText} numberOfLines={2}>
            {toastMsg.text}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.fabBtn, Shadows.lg, isCapturing && styles.fabBtnBusy]}
        onPress={handleCapture}
        disabled={isCapturing}
        activeOpacity={0.85}
      >
        {isCapturing ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <MaterialCommunityIcons name="cellphone-screenshot" size={18} color="#FFFFFF" />
        )}
        <Text allowFontScaling={false} style={styles.fabLabel}>
          {isCapturing ? t('Đang chụp...', 'Saving...') : t('Chụp Mockup', 'Capture')}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 99999,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingRight: 14,
    paddingBottom: 78,
  },
  fabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  fabBtnBusy: {
    backgroundColor: Colors.primary,
  },
  fabLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  toastBanner: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  toastSuccess: {
    backgroundColor: 'rgba(5, 150, 105, 0.95)',
  },
  toastError: {
    backgroundColor: 'rgba(220, 38, 38, 0.95)',
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
});
