import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ShoppingCart, Plus, Minus, Trash2, LogOut, Settings, Package, Store, Users, Receipt, Search, ImagePlus, ArrowLeft, Printer, MessageCircle, FileText, CheckCircle2, BarChart3, UserCog, RefreshCw, Home, TrendingUp, Calendar, User, Handshake, Briefcase, ShieldCheck, Weight, Bell, Mail, MoreVertical, FolderOpen } from 'lucide-react';
import { storage } from './storage';

const uid = () => Math.random().toString(36).slice(2, 10);
const CATEGORIES_DEFAULT = ['Porcelanato', 'Cerâmica', 'Pedras', 'Argamassa', 'Rejunte', 'Outros'];
const currency = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const clampPercent = (v) => { const n = Number(v); if (isNaN(n)) return 0; return Math.min(100, Math.max(0, n)); };

function resizeImage(file, maxW = 640, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function resizeLogo(file, maxW = 400, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ dataUrl: canvas.toDataURL('image/png', quality), width: canvas.width, height: canvas.height });
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const FICHA_TECNICA_MAX_BYTES = 700 * 1024; // folga abaixo do limite de ~1MB por documento no Firestore

function fileToDataUrl(file, maxBytes = FICHA_TECNICA_MAX_BYTES) {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) { reject(new Error('arquivo muito grande')); return; }
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Ficha técnica (PDF) é compartilhada por categoria (uma para Cimentício, outra
// para Pedras Naturais) — fica guardada num documento próprio, separado dos
// produtos, pra não deixar pesado o carregamento do catálogo.
const loadGlobalFile = async (key) => {
  try {
    const r = await storage.get(key);
    if (!r) return null;
    return JSON.parse(r.value);
  } catch (e) { console.error(e); return null; }
};
const linkBtnStyle = { background: 'none', border: 'none', color: '#2563eb', textDecoration: 'underline', cursor: 'pointer', padding: 0, font: 'inherit' };

// ---- Informativos e fichas técnicas (lista de PDFs) ----
// Índice (nomes) fica em 'infoDocsIndex'; cada PDF fica em 'infoDoc:<id>' (documento próprio, pra não pesar).
const readInfoIndexStrict = async () => {
  const r = await storage.get('infoDocsIndex'); // lança erro se falhar (não devolve lista vazia por engano)
  return r ? JSON.parse(r.value) : null;
};
async function loadInfoDocs() {
  try {
    let idx = await readInfoIndexStrict();
    if (idx === null) {
      idx = [];
      // Migra as 2 fichas por categoria da versão anterior, se existirem.
      const legacy = [['fichaTecnicaCimenticio', 'Ficha técnica — Cimentício'], ['fichaTecnicaPedrasNaturais', 'Ficha técnica — Pedras Naturais']];
      for (const [key, name] of legacy) {
        const f = await loadGlobalFile(key);
        if (f && f.data) {
          const id = uid();
          await storage.set(`infoDoc:${id}`, JSON.stringify({ data: f.data }));
          idx.push({ id, name, fileName: f.name || '' });
        }
      }
      await storage.set('infoDocsIndex', JSON.stringify(idx));
    }
    return idx;
  } catch (e) { console.error(e); return null; }
}
async function addInfoDoc(name, fileName, data) {
  const id = uid();
  await storage.set(`infoDoc:${id}`, JSON.stringify({ data }));
  const idx = (await readInfoIndexStrict()) || [];
  const next = [...idx, { id, name, fileName }];
  await storage.set('infoDocsIndex', JSON.stringify(next));
  return next;
}
async function removeInfoDoc(id) {
  const idx = (await readInfoIndexStrict()) || [];
  const next = idx.filter(d => d.id !== id);
  await storage.set('infoDocsIndex', JSON.stringify(next));
  await storage.set(`infoDoc:${id}`, JSON.stringify(null)).catch(() => {});
  return next;
}
async function downloadInfoDoc(entry) {
  const file = await loadGlobalFile(`infoDoc:${entry.id}`);
  if (!file || !file.data) { window.alert('Não foi possível carregar esse documento agora. Tente novamente.'); return; }
  const link = document.createElement('a');
  link.href = file.data;
  link.download = entry.fileName || `${entry.name}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function addLetterhead(doc, branding) {
  let y = 20;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pdfLogo = branding?.logoPdf || branding?.logo;
  const pdfLogoW = branding?.logoPdf ? branding.logoPdfW : branding?.logoW;
  const pdfLogoH = branding?.logoPdf ? branding.logoPdfH : branding?.logoH;
  if (pdfLogo) {
    const maxW = 44;
    const ratio = (pdfLogoW && pdfLogoH) ? (pdfLogoH / pdfLogoW) : 1;
    const w = maxW;
    const h = Math.min(34, maxW * ratio);
    const x = (pageWidth - w) / 2;
    try { doc.addImage(pdfLogo, 'PNG', x, 10, w, h); } catch (e) { /* ignore malformed image */ }
    y = 10 + h + 6;
    if (branding.companyName) {
      doc.setFontSize(9);
      doc.setTextColor(110);
      doc.text(branding.companyName, pageWidth / 2, y, { align: 'center' });
      doc.setTextColor(0);
      y += 6;
    }
    doc.setDrawColor(220);
    doc.line(14, y, pageWidth - 14, y);
    doc.setDrawColor(0);
    y += 8;
  } else if (branding?.companyName) {
    doc.setFontSize(11);
    doc.text(branding.companyName, pageWidth / 2, 16, { align: 'center' });
    y = 24;
  }
  return y;
}

function itemPackagingInfo(item) {
  const pesoTotal = item.peso ? Number(item.peso) * item.qty : null;
  const embalagensNecessarias = item.qtdEmbalagem ? Math.ceil(item.qty / Number(item.qtdEmbalagem)) : null;
  const caixasNecessarias = (!item.caixaNaoSeAplica && item.qtdCaixa) ? Math.ceil(item.qty / Number(item.qtdCaixa)) : null;
  return { pesoTotal, embalagensNecessarias, caixasNecessarias, caixaNaoSeAplica: item.caixaNaoSeAplica };
}

function packagingLine(item) {
  const info = itemPackagingInfo(item);
  const parts = [];
  if (info.pesoTotal) parts.push(`Peso total: ${info.pesoTotal.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`);
  if (info.embalagensNecessarias) parts.push(`Embalagens: ${info.embalagensNecessarias}`);
  if (info.caixaNaoSeAplica) parts.push('Caixa: não se aplica');
  else if (info.caixasNecessarias) parts.push(`Caixas: ${info.caixasNecessarias}`);
  return parts.join(' · ');
}

function orderTotalWeight(order) {
  return (order.items || []).reduce((sum, i) => sum + (i.peso ? Number(i.peso) * i.qty : 0), 0);
}

function isWithinPeriod(isoDate, period, customFrom, customTo) {
  if (period === 'todos') return true;
  const d = new Date(isoDate);
  const now = new Date();
  if (period === 'dia') return d.toDateString() === now.toDateString();
  if (period === 'semana') {
    const start = new Date(now); start.setDate(now.getDate() - now.getDay()); start.setHours(0, 0, 0, 0);
    return d >= start;
  }
  if (period === 'mes') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  if (period === 'periodo') {
    const ds = isoDate.slice(0, 10);
    if (customFrom && ds < customFrom) return false;
    if (customTo && ds > customTo) return false;
    return true;
  }
  return true;
}

function generateOrderNumber(store, allOrders) {
  const year = new Date().getFullYear();
  const lettersOnly = (store?.name || 'XX').toUpperCase().replace(/[^A-Z]/g, '');
  const prefix = (lettersOnly.slice(0, 2) || 'XX').padEnd(2, 'X');
  const yearPrefix = `${prefix}-${year}-`;
  const seqNums = allOrders
    .filter(o => o.storeId === store?.id && o.numero && o.numero.startsWith(yearPrefix))
    .map(o => parseInt(o.numero.slice(yearPrefix.length), 10))
    .filter(n => !isNaN(n));
  const next = (seqNums.length ? Math.max(...seqNums) : 0) + 1;
  return `${yearPrefix}${String(next).padStart(4, '0')}`;
}

function getMissingFields(order) {
  const missing = [];
  if (!order.cliente?.nome?.trim()) missing.push('nome do cliente');
  if (!order.cliente?.telefone?.trim()) missing.push('telefone do cliente');
  if (!order.cliente?.endereco?.trim()) missing.push('endereço do cliente');
  if (!order.items || order.items.length === 0) missing.push('itens do pedido');
  return missing;
}

function drawPdfTable(doc, x0, y0, columns, rows, totalsRow, fontSize = 9) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const usableWidth = pageWidth - x0 * 2;
  const specifiedWidth = columns.reduce((s, c) => s + c.width, 0);
  const scale = usableWidth / specifiedWidth;
  const cols = columns.map(c => ({ ...c, width: c.width * scale }));
  const totalWidth = cols.reduce((s, c) => s + c.width, 0);

  const bottom = doc.internal.pageSize.getHeight() - 20;
  const rowH = fontSize + 2.5;
  let y = y0;
  const drawHeader = () => {
    doc.setFillColor(230, 227, 218);
    doc.rect(x0, y - (fontSize - 2), totalWidth, rowH, 'F');
    doc.setFontSize(fontSize);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(40, 38, 32);
    let x = x0;
    cols.forEach(col => {
      if (col.align === 'right') doc.text(col.label, x + col.width - 2, y, { align: 'right' });
      else doc.text(col.label, x + 2, y);
      x += col.width;
    });
    doc.setFont(undefined, 'normal');
    doc.setTextColor(0, 0, 0);
    y += rowH;
  };
  drawHeader();
  doc.setFontSize(fontSize);
  rows.forEach((row, i) => {
    if (i % 2 === 1) {
      doc.setFillColor(247, 246, 241);
      doc.rect(x0, y - (fontSize - 2), totalWidth, rowH, 'F');
    }
    let x = x0;
    cols.forEach((col, ci) => {
      let val = row[ci] == null ? '' : String(row[ci]);
      if (col.maxChars) val = val.slice(0, col.maxChars);
      if (col.align === 'right') doc.text(val, x + col.width - 2, y, { align: 'right' });
      else doc.text(val, x + 2, y);
      x += col.width;
    });
    y += rowH;
    if (y > bottom) { doc.addPage(); y = 20; drawHeader(); }
  });
  doc.setDrawColor(200, 197, 188);
  doc.line(x0, y - rowH + (fontSize - 4), x0 + totalWidth, y - rowH + (fontSize - 4));
  doc.setDrawColor(0, 0, 0);

  if (totalsRow) {
    if (y + rowH > bottom) { doc.addPage(); y = 20; drawHeader(); }
    doc.setDrawColor(160, 157, 148);
    doc.line(x0, y - (fontSize - 2), x0 + totalWidth, y - (fontSize - 2));
    doc.setDrawColor(0, 0, 0);
    doc.setFont(undefined, 'bold');
    let x = x0;
    cols.forEach((col, ci) => {
      const val = totalsRow[ci] == null ? '' : String(totalsRow[ci]);
      if (col.align === 'right') doc.text(val, x + col.width - 2, y, { align: 'right' });
      else doc.text(val, x + 2, y);
      x += col.width;
    });
    doc.setFont(undefined, 'normal');
    y += rowH;
  }
  return y;
}

function pdfHeader(doc, branding, title, subtitleLines = [], titleSize = 15) {
  let y = addLetterhead(doc, branding);
  doc.setFont(undefined, 'bold');
  doc.setFontSize(titleSize);
  doc.setTextColor(20, 19, 17);
  doc.text(title, 14, y); y += 7;
  doc.setFont(undefined, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 108, 100);
  subtitleLines.filter(Boolean).forEach(line => { doc.text(line, 14, y); y += 5; });
  doc.setTextColor(0, 0, 0);
  return y + 4;
}

function pdfFooterStamp(doc, branding) {
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const h = doc.internal.pageSize.getHeight();
    const w = doc.internal.pageSize.getWidth();
    if (branding?.footerText) {
      doc.setFontSize(8);
      doc.setTextColor(120, 118, 110);
      doc.text(branding.footerText, w / 2, h - 15, { align: 'center', maxWidth: w - 28 });
      doc.setTextColor(0, 0, 0);
    }
    doc.setFontSize(7.5);
    doc.setTextColor(150, 148, 140);
    doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, 14, h - 8);
    doc.text(`${i}/${pageCount}`, w - 14, h - 8, { align: 'right' });
    doc.setTextColor(0, 0, 0);
  }
}

function cleanPhoneForWa(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length <= 11) digits = '55' + digits;
  return digits;
}

function notifyPhoneForOrder(order, stores, representantes, gerentes) {
  const store = stores.find(s => s.id === order.storeId);
  if (store?.representanteId) {
    const rep = representantes.find(r => r.id === store.representanteId);
    if (rep?.telefone) return rep.telefone;
  }
  if (store?.whatsappPedidos && String(store.whatsappPedidos).trim()) return store.whatsappPedidos;
  const ger = gerentes.find(g => g.storeId === order.storeId && g.status !== 'pendente');
  if (ger?.telefone) return ger.telefone;
  return null;
}

function conversionWaLink(order, phone) {
  const number = cleanPhoneForWa(phone);
  if (!number) return null;
  const lines = [
    `*Novo pedido fechado* — nº ${order.numero || '—'}`,
    `Loja: ${order.storeName}`,
    `Vendedor: ${order.vendorName}`,
    `Cliente: ${order.cliente.nome}`,
    `Valor: ${currency(order.total)}`,
  ].join('\n');
  return `https://wa.me/${number}?text=${encodeURIComponent(lines)}`;
}

function periodLabel(period, customFrom, customTo) {
  if (period === 'dia') return 'Hoje';
  if (period === 'semana') return 'Esta semana';
  if (period === 'mes') return 'Este mês';
  if (period === 'periodo') return `${customFrom || 'início'} até ${customTo || 'hoje'}`;
  return 'Todo o histórico';
}

function vendorRanking(storeId, orders, vendors) {
  return vendors.filter(v => v.storeId === storeId).map(v => {
    const pedidos = orders.filter(o => o.vendorId === v.id && o.storeId === storeId && o.status === 'pedido');
    const total = pedidos.reduce((s, o) => s + (Number(o.total) || 0), 0);
    return { id: v.id, name: v.name, total, count: pedidos.length };
  }).sort((a, b) => b.total - a.total);
}

function exportOrdersCSV(orders, filename) {
  const headers = ['Numero', 'Data', 'Loja', 'Vendedor', 'Cliente', 'Telefone', 'Status', 'Total', 'ComissaoLoja', 'ComissaoVendedor', 'ComissaoVendedorPaga', 'ComissaoRepresentante', 'ComissaoRepresentantePaga'];
  const rows = orders.map(o => [
    o.numero || '', new Date(o.createdAt).toLocaleDateString('pt-BR'), o.storeName, o.vendorName, o.cliente?.nome || '', o.cliente?.telefone || '',
    o.status === 'pedido' ? 'Pedido' : 'Orçamento', o.total, o.commissionStoreValue, o.commissionVendorValue,
    o.vendorCommissionPaid ? 'Sim' : 'Não', o.commissionRepresentanteValue || 0, o.representanteCommissionPaid ? 'Sim' : 'Não',
  ]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function shareOrDownloadPdf(doc, filename) {
  try {
    const blob = doc.output('blob');
    const file = new File([blob], filename, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancelled';
  }
  doc.save(filename);
  return 'downloaded';
}

function ReportPdfButtons({ pdfLibReady, buildDoc, filename }) {
  const [status, setStatus] = useState('');
  const handleDownload = () => { const doc = buildDoc(); doc.save(filename); };
  const handleShare = async () => {
    const doc = buildDoc();
    const result = await shareOrDownloadPdf(doc, filename);
    setStatus(result === 'downloaded' ? 'Seu aparelho não suporta compartilhar direto — o PDF foi baixado.' : '');
  };
  return (
    <div className="pdf-actions">
      <button className="btn-secondary" disabled={!pdfLibReady} onClick={handleDownload}>
        <Printer size={16} /> {pdfLibReady ? 'Baixar PDF' : 'Preparando gerador de PDF…'}
      </button>
      <button className="btn-whatsapp" disabled={!pdfLibReady} onClick={handleShare}>
        <MessageCircle size={16} /> Compartilhar por WhatsApp
      </button>
      {status && <p className="hint">{status}</p>}
    </div>
  );
}

const DEFAULT_CATEGORIAS = ['PEDRAS NATURAIS', 'TIJOLINHOS', 'SEIXOS', 'CUBAS', 'CIMENTICIOS', 'LINHAS DE PISCINA', 'MOSAICOS'];
const DEFAULT_PRODUCT_OPTIONS = { acabamentos: ['Natural', 'Etrusco', 'Ox'], cores: ['Branco', 'Cinza', 'Creme'], categorias: DEFAULT_CATEGORIAS };
// Chave "solta" pra comparar categorias parecidas (ignora acento, maiúscula e plural simples): CUBA = CUBAS = Cubas.
const catKey = (c) => (c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().split(/\s+/).map(w => (w.length > 3 ? w.replace(/S$/, '') : w)).join(' ');
// Cópia de segurança diária: guarda o estado de ANTES da primeira alteração do dia, para poder restaurar.
const todayStr = () => new Date().toISOString().slice(0, 10);
async function backupOnce(key, raw) {
  try {
    if (!raw) return;
    const bk = `backup:${key}:${todayStr()}`;
    const ex = await storage.get(bk);
    if (!ex) await storage.set(bk, raw);
  } catch (e) { console.error('backup', e); }
}
const FAILED = Symbol('failed');
// "Lista de apagados": ids de produtos apagados de vez. Qualquer versão nova do app esconde esses ids,
// mesmo que uma cópia antiga do app recrie o produto por engano.
async function readTombstones() {
  const r = await storage.get('productTombstones');
  const v = r ? JSON.parse(r.value) : [];
  return Array.isArray(v) ? v : [];
}
async function addTombstones(ids) {
  const cur = await readTombstones();
  const set = new Set(cur); ids.forEach(i => set.add(i));
  await storage.set('productTombstones', JSON.stringify([...set]));
}
const SAFE_LIST_KEYS = ['vendors', 'stores', 'representantes', 'gerentes'];

const STORAGE_KEYS = { stores: 'stores', vendors: 'vendors', representantes: 'representantes', gerentes: 'gerentes', products: 'products', orders: 'orders', adminPin: 'adminPin', branding: 'branding', metas: 'metas', notifications: 'notifications', productOptions: 'productOptions' };

// Guarda no aparelho quem está logado, pra não deslogar ao atualizar a página (puxar a tela pra baixo).
const SESSION_KEY = 'catalogoSession';
const CART_KEY = 'catalogoCart';
function saveSession(role, id) { try { localStorage.setItem(SESSION_KEY, JSON.stringify({ role, id: id || null })); } catch {} }
function clearSession() { try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(CART_KEY); } catch {} }

export default function App() {
  const [ready, setReady] = useState(false);
  const [pdfLibReady, setPdfLibReady] = useState(false);
  // (o catálogo em PDF lê estes dados na hora do clique)
  const [refreshing, setRefreshing] = useState(false);
  const [stores, setStores] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [representantes, setRepresentantes] = useState([]);
  const [gerentes, setGerentes] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [adminPin, setAdminPin] = useState('1234');
  const [branding, setBranding] = useState({ logo: '', logoW: 0, logoH: 0, logoPdf: '', logoPdfW: 0, logoPdfH: 0, companyName: '', footerText: '', companyPhone: '', companyEmail: '' });
  __catalogData.branding = branding; __catalogData.products = products;
  const [metas, setMetas] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [productOptions, setProductOptions] = useState(DEFAULT_PRODUCT_OPTIONS);

  const [screen, setScreen] = useState('login');
  const [loginTab, setLoginTab] = useState('vendor');
  const [loginStoreId, setLoginStoreId] = useState('');
  const [loginVendorId, setLoginVendorId] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [loginRepId, setLoginRepId] = useState('');
  const [loginRepPin, setLoginRepPin] = useState('');
  const [loginGerId, setLoginGerId] = useState('');
  const [loginGerPin, setLoginGerPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [adminPinInput, setAdminPinInput] = useState('');

  const [currentVendor, setCurrentVendor] = useState(null);
  const [currentRepresentante, setCurrentRepresentante] = useState(null);
  const [currentGerente, setCurrentGerente] = useState(null);
  const [cart, setCart] = useState([]);
  const [qtyPromptProductId, setQtyPromptProductId] = useState(null);
  const [activeCategory, setActiveCategory] = useState('Todos');
  const [search, setSearch] = useState('');
  const [checkout, setCheckout] = useState({ nome: '', telefone: '', endereco: '', obs: '', descontoGeral: '' });
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [lastOrder, setLastOrder] = useState(null);
  const [orderSummaryBack, setOrderSummaryBack] = useState('catalog');
  const [gerenteVendorView, setGerenteVendorView] = useState(null);
  const [repStoreView, setRepStoreView] = useState(null);
  const [adminTab, setAdminTab] = useState('pedidos');

  const loadKey = async (key, fallback) => {
    try {
      const r = await storage.get(key);
      return r ? JSON.parse(r.value) : fallback;
    } catch { return fallback; }
  };

  // Se o índice estiver vazio ou incompleto, varre o banco em busca de produtos
  // que ficaram "órfãos" (salvos individualmente, mas fora da lista de índice)
  // e reconstrói a lista automaticamente.
  const recoverOrphanProducts = async () => {
    try {
      const docs = await storage.listByPrefix('product:');
      return docs.map(d => { try { return JSON.parse(d.value); } catch { return null; } }).filter(p => p && !p.deleted);
    } catch (e) { console.error(e); return []; }
  };

  const loadProducts = async () => {
    let ids;
    try { const r = await storage.get('productIndex'); ids = r ? JSON.parse(r.value) : null; }
    catch (e) { console.error(e); return null; } // erro de leitura: mantém a lista que já está na tela
    if (ids === null) {
      // Primeira vez com o novo formato: migra os produtos que já existiam na gaveta única.
      const legacy = await loadKey(STORAGE_KEYS.products, []);
      if (legacy.length) {
        const newIds = legacy.map(p => p.id);
        await Promise.all(legacy.map(p => storage.set(`product:${p.id}`, JSON.stringify(p)).catch(() => {})));
        await storage.set('productIndex', JSON.stringify(newIds)).catch(() => {});
        return legacy;
      }
      await storage.set('productIndex', JSON.stringify([])).catch(() => {});
      return [];
    }
    let results;
    try {
      results = await Promise.all(ids.map(async id => { const r = await storage.get(`product:${id}`); return r ? JSON.parse(r.value) : null; }));
    } catch (e) { console.error(e); return null; }
    let tomb;
    try { tomb = new Set(await readTombstones()); } catch (e) { console.error(e); return null; }
    const found = results.filter(p => p && !p.deleted && !tomb.has(p.id));
    // A recuperação automática só roda se a lista de produtos estiver totalmente vazia (acidente grave).
    // Se faltar algum item, NÃO varre o banco: isso trazia de volta produtos já apagados.
    if (ids.length === 0 && found.length === 0) {
      const recovered = (await recoverOrphanProducts()).filter(p => !tomb.has(p.id));
      if (recovered.length > 0) {
        await storage.set('productIndex', JSON.stringify(recovered.map(p => p.id))).catch(() => {});
        return recovered;
      }
    }
    return found;
  };

  const loadBranding = async () => {
    // Leitura "estrita": se der erro de leitura, NÃO considera que a logo não existe (e nunca grava vazio por cima).
    const strict = async (key) => { const r = await storage.get(key); return r ? JSON.parse(r.value) : null; };
    let info, logo, logoPdf;
    try {
      [info, logo, logoPdf] = await Promise.all([strict('brandingInfo'), strict('brandingLogo'), strict('brandingLogoPdf')]);
    } catch (e1) {
      try {
        [info, logo, logoPdf] = await Promise.all([strict('brandingInfo'), strict('brandingLogo'), strict('brandingLogoPdf')]);
      } catch (e2) { console.error(e2); return null; }
    }
    if (info === null && logo === null && logoPdf === null) {
      // Primeira vez com o novo formato: migra o registro único antigo, separando cada logo.
      const legacy = await loadKey(STORAGE_KEYS.branding, null);
      const infoPart = { companyName: legacy?.companyName || '', footerText: legacy?.footerText || '', companyPhone: legacy?.companyPhone || '', companyEmail: legacy?.companyEmail || '' };
      const logoPart = { logo: legacy?.logo || '', logoW: legacy?.logoW || 0, logoH: legacy?.logoH || 0 };
      const logoPdfPart = { logoPdf: legacy?.logoPdf || '', logoPdfW: legacy?.logoPdfW || 0, logoPdfH: legacy?.logoPdfH || 0 };
      await Promise.all([
        storage.set('brandingInfo', JSON.stringify(infoPart)).catch(() => {}),
        storage.set('brandingLogo', JSON.stringify(logoPart)).catch(() => {}),
        storage.set('brandingLogoPdf', JSON.stringify(logoPdfPart)).catch(() => {}),
      ]);
      return { ...infoPart, ...logoPart, ...logoPdfPart };
    }
    return {
      companyName: info?.companyName || '', footerText: info?.footerText || '', companyPhone: info?.companyPhone || '', companyEmail: info?.companyEmail || '',
      logo: logo?.logo || '', logoW: logo?.logoW || 0, logoH: logo?.logoH || 0,
      logoPdf: logoPdf?.logoPdf || '', logoPdfW: logoPdf?.logoPdfW || 0, logoPdfH: logoPdf?.logoPdfH || 0,
    };
  };

  const refreshAll = async () => {
    setRefreshing(true);
    // Leitura estrita: se alguma leitura falhar, a tela mantém o que já tinha (nunca troca por lista vazia).
    const ld = async (key, fallback) => {
      for (let i = 0; i < 2; i++) {
        try { const r = await storage.get(key); return r ? JSON.parse(r.value) : fallback; } catch (e) { console.error(e); }
      }
      return FAILED;
    };
    const [s, v, rep, ger, p, o, pin, br, met, notif, popts] = await Promise.all([
      ld(STORAGE_KEYS.stores, []), ld(STORAGE_KEYS.vendors, []), ld(STORAGE_KEYS.representantes, []), ld(STORAGE_KEYS.gerentes, []),
      loadProducts(), ld(STORAGE_KEYS.orders, []), ld(STORAGE_KEYS.adminPin, '1234'), loadBranding(),
      ld(STORAGE_KEYS.metas, []), ld(STORAGE_KEYS.notifications, []),
      ld(STORAGE_KEYS.productOptions, DEFAULT_PRODUCT_OPTIONS),
    ]);
    const okv = (x) => x !== FAILED;
    if (okv(s)) setStores(s); if (okv(v)) setVendors(v); if (okv(rep)) setRepresentantes(rep); if (okv(ger)) setGerentes(ger);
    if (p) setProducts(p); if (okv(o)) setOrders(o); if (okv(pin)) setAdminPin(pin); if (br) setBranding(br);
    if (okv(met)) setMetas(met); if (okv(notif)) setNotifications(notif); if (okv(popts)) setProductOptions({ ...DEFAULT_PRODUCT_OPTIONS, ...popts });
    setRefreshing(false);
    const fix = (x, d) => (okv(x) ? x : d);
    return { s: fix(s, []), v: fix(v, []), rep: fix(rep, []), ger: fix(ger, []), p: p || [], o: fix(o, []), pin: fix(pin, '1234'), br, met: fix(met, []), notif: fix(notif, []), popts: fix(popts, {}) };
  };

  useEffect(() => {
    if (window.jspdf) { setPdfLibReady(true); return; }
    // Tenta 3 endereços diferentes (se um site estiver fora do ar, usa o próximo) e repete se tudo falhar.
    const urls = [
      'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
      'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
      'https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js',
    ];
    let cancelled = false;
    const tryLoad = (i, round) => {
      if (cancelled || window.jspdf) { if (window.jspdf) setPdfLibReady(true); return; }
      if (i >= urls.length) { if (round < 3) setTimeout(() => tryLoad(0, round + 1), 4000); else setPdfLibReady(false); return; }
      const script = document.createElement('script');
      script.src = urls[i];
      script.async = true;
      script.onload = () => { if (window.jspdf) setPdfLibReady(true); else tryLoad(i + 1, round); };
      script.onerror = () => { script.remove(); tryLoad(i + 1, round); };
      document.head.appendChild(script);
    };
    tryLoad(0, 0);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    (async () => {
      const data = await refreshAll();
      try {
        const ses = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
        if (ses && ses.role === 'vendor') {
          const v = data.v.find(x => x.id === ses.id);
          if (v) {
            setCurrentVendor(v);
            try { const c = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); if (Array.isArray(c)) setCart(c); } catch {}
            setScreen('catalog');
          }
        } else if (ses && ses.role === 'rep') {
          const r = data.rep.find(x => x.id === ses.id);
          if (r) { setCurrentRepresentante(r); setScreen('repDashboard'); }
        } else if (ses && ses.role === 'ger') {
          const g = data.ger.find(x => x.id === ses.id);
          if (g) { setCurrentGerente(g); setScreen('gerenteDashboard'); }
        } else if (ses && ses.role === 'admin') {
          setScreen('admin');
        }
      } catch {}
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready || !currentVendor) return;
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  }, [cart, ready, currentVendor]);

  useEffect(() => {
    if (ready && (screen === 'admin' || screen === 'repDashboard' || screen === 'gerenteDashboard')) { refreshAll(); }
  }, [screen]);

  useEffect(() => {
    if (!ready || (screen !== 'repDashboard' && screen !== 'gerenteDashboard' && screen !== 'admin')) return;
    const id = setInterval(() => { refreshAll(); }, 30000);
    return () => clearInterval(id);
  }, [ready, screen]);

  const mutate = async (key, updater, setter) => {
    let current;
    let rawCurrent = null;
    let readOk = false;
    for (let attempt = 0; attempt < 2 && !readOk; attempt++) {
      try {
        const r = await storage.get(key);
        current = r ? JSON.parse(r.value) : [];
        rawCurrent = r ? r.value : null;
        readOk = true;
      } catch (e) { console.error(e); }
    }
    // Se não conseguiu ler, NÃO grava (evita apagar os dados existentes por engano).
    if (!readOk) throw new Error('Não foi possível ler os dados agora. Tente novamente.');
    const next = updater(current);
    // Trava: listas importantes não podem perder vários itens de uma vez só (proteção contra gravação errada).
    if (SAFE_LIST_KEYS.includes(key) && Array.isArray(current) && Array.isArray(next) && next.length < current.length - 1) {
      window.alert('Por segurança, essa alteração foi bloqueada: ela removeria vários cadastros de uma vez. Atualize a página e tente de novo.');
      throw new Error('Alteração bloqueada por segurança.');
    }
    if (SAFE_LIST_KEYS.includes(key)) await backupOnce(key, rawCurrent);
    setter(next);
    try { await storage.set(key, JSON.stringify(next)); } catch (e) { console.error(e); }
    return next;
  };

  const mutateStores = (updater) => mutate(STORAGE_KEYS.stores, updater, setStores);
  const mutateVendors = (updater) => mutate(STORAGE_KEYS.vendors, updater, setVendors);
  const mutateRepresentantes = (updater) => mutate(STORAGE_KEYS.representantes, updater, setRepresentantes);
  const mutateGerentes = (updater) => mutate(STORAGE_KEYS.gerentes, updater, setGerentes);
  const mutateMetas = (updater) => mutate(STORAGE_KEYS.metas, updater, setMetas);
  const addProductOption = async (kind, value) => {
    const clean = (value || '').trim();
    if (!clean) return;
    const next = { ...productOptions, [kind]: productOptions[kind].some(v => v.toLowerCase() === clean.toLowerCase()) ? productOptions[kind] : [...productOptions[kind], clean] };
    setProductOptions(next);
    await storage.set(STORAGE_KEYS.productOptions, JSON.stringify(next)).catch(() => {});
  };
  const persistProductOptions = async (next) => {
    setProductOptions(next);
    await storage.set(STORAGE_KEYS.productOptions, JSON.stringify(next)).catch(() => {});
  };
  // Renomeia uma categoria e atualiza todos os produtos que a usam (se o novo nome já existir, junta as duas).
  const renameCategory = async (oldName, newName) => {
    const clean = (newName || '').trim();
    if (!clean) return;
    const oldKey = oldName.trim().toUpperCase();
    const seen = new Set(); const list = [];
    productOptions.categorias.forEach(c => {
      const name = c.trim().toUpperCase() === oldKey ? clean : c;
      if (!seen.has(name.toUpperCase())) { seen.add(name.toUpperCase()); list.push(name); }
    });
    await persistProductOptions({ ...productOptions, categorias: list });
    for (const p of products.filter(p => (p.category || '').trim().toUpperCase() === oldKey)) {
      await saveProduct({ ...p, category: clean });
    }
  };
  // Só apaga categoria sem produtos. Devolve quantos produtos ainda usam (0 = apagou).
  const deleteCategory = async (name) => {
    const key = name.trim().toUpperCase();
    const used = products.filter(p => (p.category || '').trim().toUpperCase() === key).length;
    if (used > 0) return used;
    await persistProductOptions({ ...productOptions, categorias: productOptions.categorias.filter(c => c.trim().toUpperCase() !== key) });
    return 0;
  };
  // Uma única vez: deixa a lista com as categorias padrão + as que já existiam nos produtos, e ajusta
  // para o nome padrão os produtos com nome parecido (ex.: CUBA -> CUBAS).
  const migrateCategorias = async () => {
    if (productOptions.categoriasMigradas) return;
    const canon = [...DEFAULT_CATEGORIAS];
    const extras = [];
    const changes = [];
    products.forEach(p => {
      const c = (p.category || '').trim();
      if (!c) return;
      const hit = canon.find(x => catKey(x) === catKey(c));
      if (hit) { if (hit !== c) changes.push({ ...p, category: hit }); }
      else if (!extras.some(x => catKey(x) === catKey(c))) extras.push(c);
    });
    await persistProductOptions({ ...productOptions, categorias: [...canon, ...extras], categoriasMigradas: true });
    for (const p of changes) await saveProduct(p);
  };
  const categoryApi = { renameCategory, deleteCategory, migrateCategorias };
  const mutateNotifications = (updater) => mutate(STORAGE_KEYS.notifications, updater, setNotifications);

  const updateMyVendorPin = async (pin) => {
    const next = await mutateVendors(current => current.map(v => v.id === currentVendor.id ? { ...v, pin } : v));
    const updated = next.find(v => v.id === currentVendor.id);
    if (updated) setCurrentVendor(updated);
  };
  const updateMyRepresentantePin = async (pin) => {
    const next = await mutateRepresentantes(current => current.map(r => r.id === currentRepresentante.id ? { ...r, pin } : r));
    const updated = next.find(r => r.id === currentRepresentante.id);
    if (updated) setCurrentRepresentante(updated);
  };
  const updateMyGerentePin = async (pin) => {
    const next = await mutateGerentes(current => current.map(g => g.id === currentGerente.id ? { ...g, pin } : g));
    const updated = next.find(g => g.id === currentGerente.id);
    if (updated) setCurrentGerente(updated);
  };
  // Lê o índice "na unha": se a leitura falhar, lança erro em vez de devolver uma
  // lista vazia — assim quem chama sabe que não deve salvar por cima do índice.
  const loadProductIndexStrict = async () => {
    const r = await storage.get('productIndex');
    return r ? JSON.parse(r.value) : [];
  };
  const saveProduct = async (product) => {
    try { await storage.set(`product:${product.id}`, JSON.stringify(product)); } catch (e) { console.error(e); }
    try {
      const idx = await loadProductIndexStrict();
      if (!idx.includes(product.id)) {
        if (idx.length > 0) await backupOnce('productIndex', JSON.stringify(idx));
        await storage.set('productIndex', JSON.stringify([...idx, product.id]));
      }
    } catch (e) {
      console.error('Não foi possível atualizar o índice de produtos com segurança, tente novamente:', e);
    }
    setProducts(current => {
      const exists = current.some(p => p.id === product.id);
      return exists ? current.map(p => p.id === product.id ? product : p) : [...current, product];
    });
  };
  const deleteProductById = async (id) => {
    try {
      const idx = await loadProductIndexStrict();
      if (idx.length > 0) await backupOnce('productIndex', JSON.stringify(idx));
      await storage.set('productIndex', JSON.stringify(idx.filter(x => x !== id)));
    } catch (e) {
      console.error('Não foi possível atualizar o índice de produtos com segurança, tente novamente:', e);
    }
    try { await addTombstones([id]); } catch (e) { console.error(e); }
    // Apaga também o cadastro do produto, para a recuperação automática não trazer ele de volta.
    try {
      if (storage.remove) await storage.remove(`product:${id}`);
      else await storage.set(`product:${id}`, JSON.stringify({ id, deleted: true }));
    } catch (e) {
      try { await storage.set(`product:${id}`, JSON.stringify({ id, deleted: true })); } catch (e2) { console.error(e2); }
    }
    setProducts(current => current.filter(p => p.id !== id));
  };
  const mutateOrders = (updater) => mutate(STORAGE_KEYS.orders, updater, setOrders);
  const mutateAdminPin = (pin) => { setAdminPin(pin); storage.set(STORAGE_KEYS.adminPin, JSON.stringify(pin)).catch(() => {}); };
  const updateBranding = async (next) => {
    setBranding(next);
    const infoPart = { companyName: next.companyName || '', footerText: next.footerText || '', companyPhone: next.companyPhone || '', companyEmail: next.companyEmail || '' };
    const logoPart = { logo: next.logo || '', logoW: next.logoW || 0, logoH: next.logoH || 0 };
    const logoPdfPart = { logoPdf: next.logoPdf || '', logoPdfW: next.logoPdfW || 0, logoPdfH: next.logoPdfH || 0 };
    const results = await Promise.allSettled([
      storage.set('brandingInfo', JSON.stringify(infoPart)),
      storage.set('brandingLogo', JSON.stringify(logoPart)),
      storage.set('brandingLogoPdf', JSON.stringify(logoPdfPart)),
    ]);
    return results.every(r => r.status === 'fulfilled');
  };

  // Cadastro feito pelo próprio vendedor: entra como "pendente" até o admin aprovar e definir a comissão.
  const doVendorSignup = async ({ name, storeId, pin }) => {
    const nm = (name || '').trim();
    if (!nm || !storeId || !/^\d{4,6}$/.test(pin || '')) return { ok: false, error: 'Preencha o nome, escolha a loja e crie um PIN de 4 a 6 números.' };
    let current;
    try {
      const r = await storage.get(STORAGE_KEYS.vendors);
      current = r ? JSON.parse(r.value) : [];
    } catch (e) { console.error(e); return { ok: false, error: 'Não foi possível enviar agora. Tente novamente em instantes.' }; }
    if (current.some(v => v.storeId === storeId && (v.name || '').trim().toLowerCase() === nm.toLowerCase())) {
      return { ok: false, error: 'Já existe um vendedor com esse nome nessa loja. Se é você, volte e entre; se o cadastro ainda não foi aprovado, aguarde a TSX.' };
    }
    const novo = { id: uid(), name: nm, storeId, commissionPercent: 0, pin, status: 'pendente', createdAt: new Date().toISOString() };
    const next = [...current, novo];
    if (current.length > 0) await backupOnce(STORAGE_KEYS.vendors, JSON.stringify(current));
    try { await storage.set(STORAGE_KEYS.vendors, JSON.stringify(next)); }
    catch (e) { console.error(e); return { ok: false, error: 'Não foi possível gravar o cadastro. Motivo técnico: ' + ((e && (e.code || e.message)) || 'desconhecido') }; }
    // Confere no banco se o cadastro realmente entrou antes de avisar que foi enviado.
    try {
      const chk = await storage.get(STORAGE_KEYS.vendors);
      const lista = chk ? JSON.parse(chk.value) : [];
      if (!lista.some(v => v.id === novo.id)) return { ok: false, error: 'O cadastro não foi confirmado no banco de dados. Tente novamente; se repetir, avise a TSX.' };
      setVendors(lista);
    } catch (e) { console.error(e); return { ok: false, error: 'Não foi possível confirmar o cadastro. Motivo técnico: ' + ((e && (e.code || e.message)) || 'desconhecido') }; }
    return { ok: true };
  };

  // Cadastro feito pelo próprio gerente: fica "pendente" até o admin aprovar.
  const doGerenteSignup = async ({ name, storeId, pin }) => {
    const nm = (name || '').trim();
    if (!nm || !storeId || !/^\d{4,6}$/.test(pin || '')) return { ok: false, error: 'Preencha o nome, escolha a loja e crie um PIN de 4 a 6 números.' };
    let current;
    try {
      const r = await storage.get(STORAGE_KEYS.gerentes);
      current = r ? JSON.parse(r.value) : [];
    } catch (e) { console.error(e); return { ok: false, error: 'Não foi possível enviar agora. Tente novamente em instantes.' }; }
    if (current.some(g => g.storeId === storeId && (g.name || '').trim().toLowerCase() === nm.toLowerCase())) {
      return { ok: false, error: 'Já existe um gerente com esse nome nessa loja. Se é você, volte e entre; se o cadastro ainda não foi aprovado, aguarde a TSX.' };
    }
    const novo = { id: uid(), name: nm, storeId, pin, telefone: '', email: '', status: 'pendente', createdAt: new Date().toISOString() };
    const next = [...current, novo];
    if (current.length > 0) await backupOnce(STORAGE_KEYS.gerentes, JSON.stringify(current));
    try { await storage.set(STORAGE_KEYS.gerentes, JSON.stringify(next)); }
    catch (e) { console.error(e); return { ok: false, error: 'Não foi possível gravar o cadastro. Motivo técnico: ' + ((e && (e.code || e.message)) || 'desconhecido') }; }
    try {
      const chk = await storage.get(STORAGE_KEYS.gerentes);
      const lista = chk ? JSON.parse(chk.value) : [];
      if (!lista.some(g => g.id === novo.id)) return { ok: false, error: 'O cadastro não foi confirmado no banco de dados. Tente novamente; se repetir, avise a TSX.' };
      setGerentes(lista);
    } catch (e) { console.error(e); return { ok: false, error: 'Não foi possível confirmar o cadastro. Motivo técnico: ' + ((e && (e.code || e.message)) || 'desconhecido') }; }
    return { ok: true };
  };

  const storeVendors = useMemo(() => vendors.filter(v => v.storeId === loginStoreId), [vendors, loginStoreId]);

  const doVendorLogin = async () => {
    const { v } = await refreshAll();
    const vendor = v.find(x => x.id === loginVendorId);
    if (!vendor) { setLoginError('Selecione um vendedor.'); return; }
    if (vendor.status === 'pendente') { setLoginError('Seu cadastro ainda está aguardando a aprovação da TSX. Assim que for aprovado, é só entrar.'); return; }
    if ((vendor.pin || '') !== loginPin) { setLoginError('PIN incorreto.'); return; }
    setCurrentVendor(vendor); setCart([]); setLoginError(''); saveSession('vendor', vendor.id); setScreen('catalog');
  };
  const doRepresentanteLogin = async () => {
    const { rep } = await refreshAll();
    const r = rep.find(x => x.id === loginRepId);
    if (!r) { setLoginError('Selecione um representante.'); return; }
    if ((r.pin || '') !== loginRepPin) { setLoginError('PIN incorreto.'); return; }
    setCurrentRepresentante(r); setLoginError(''); saveSession('rep', r.id); setScreen('repDashboard');
  };
  const doGerenteLogin = async () => {
    const { ger } = await refreshAll();
    const g = ger.find(x => x.id === loginGerId);
    if (!g) { setLoginError('Selecione um gerente.'); return; }
    if (g.status === 'pendente') { setLoginError('Seu cadastro ainda está aguardando a aprovação da TSX. Assim que for aprovado, é só entrar.'); return; }
    if ((g.pin || '') !== loginGerPin) { setLoginError('PIN incorreto.'); return; }
    setCurrentGerente(g); setLoginError(''); saveSession('ger', g.id); setScreen('gerenteDashboard');
  };
  const doAdminLogin = () => {
    if (adminPinInput === adminPin) { saveSession('admin'); setScreen('admin'); setLoginError(''); }
    else { setLoginError('PIN de administrador incorreto.'); }
  };
  const logout = () => {
    clearSession();
    setCurrentVendor(null); setCurrentRepresentante(null); setCurrentGerente(null); setCart([]); setEditingOrderId(null); setScreen('login');
    setLoginStoreId(''); setLoginVendorId(''); setLoginPin(''); setLoginRepId(''); setLoginRepPin(''); setLoginGerId(''); setLoginGerPin('');
  };

  const confirmQuantity = (productId, qty) => {
    setCart(prev => {
      if (qty <= 0) return prev.filter(i => i.productId !== productId);
      const existing = prev.find(i => i.productId === productId);
      if (existing) return prev.map(i => i.productId === productId ? { ...i, qty } : i);
      return [...prev, { productId, qty, discountPercent: 0 }];
    });
    setQtyPromptProductId(null);
  };
  const setItemDiscount = (productId, value) => {
    setCart(prev => prev.map(i => i.productId === productId ? { ...i, discountPercent: value } : i));
  };
  const removeFromCart = (productId) => setCart(prev => prev.filter(i => i.productId !== productId));

  const currentStore = currentVendor ? stores.find(s => s.id === currentVendor.storeId) : null;
  const descontoRevendaPercent = currentStore?.modalidade === 'revenda' ? clampPercent(currentStore.descontoRevenda) : 0;

  const cartDetailed = cart.map(i => {
    const p = products.find(pr => pr.id === i.productId);
    if (!p) return null;
    const discPercent = clampPercent(i.discountPercent);
    const lineTotal = p.price * i.qty * (1 - discPercent / 100);
    return { ...i, product: p, discPercent, lineTotal };
  }).filter(Boolean);
  const cartSubtotal = cartDetailed.reduce((sum, i) => sum + i.lineTotal, 0);
  const cartCount = cart.length;
  const afterResale = cartSubtotal * (1 - descontoRevendaPercent / 100);
  const generalDiscountPercent = clampPercent(checkout.descontoGeral);
  const cartTotal = afterResale * (1 - generalDiscountPercent / 100);

  const salvarOrcamento = async () => {
    if (!checkout.nome.trim()) return;
    const store = stores.find(s => s.id === currentVendor.storeId);
    const representante = store?.representanteId ? representantes.find(r => r.id === store.representanteId) : null;
    const repPercent = store?.representanteCommissionPercent || 0;
    const commissionStoreValue = cartTotal * ((store?.commissionPercent || 0) / 100);
    const commissionVendorValue = cartTotal * ((currentVendor?.commissionPercent || 0) / 100);
    const commissionRepresentanteValue = representante ? cartTotal * (repPercent / 100) : 0;
    const isEdit = !!editingOrderId;
    const newId = isEdit ? editingOrderId : uid();
    const baseFields = {
      id: newId,
      vendorId: currentVendor.id, vendorName: currentVendor.name,
      storeId: currentVendor.storeId, storeName: store?.name || '',
      representanteId: representante?.id || null,
      representanteName: representante?.name || null,
      representanteCommissionPercent: repPercent,
      cliente: { ...checkout },
      items: cartDetailed.map(i => ({
        productId: i.product.id, name: i.product.name, price: i.product.price, qty: i.qty, unidade: productUnit(i.product), discountPercent: i.discPercent,
        peso: i.product.peso || null, tamanho: i.product.tamanho || null,
        qtdEmbalagem: i.product.qtdEmbalagem || null, qtdCaixa: i.product.qtdCaixa || null, caixaNaoSeAplica: !!i.product.caixaNaoSeAplica,
      })),
      subtotal: cartSubtotal,
      descontoRevendaPercent,
      generalDiscountPercent,
      total: cartTotal,
      commissionStorePercent: store?.commissionPercent || 0,
      commissionVendorPercent: currentVendor?.commissionPercent || 0,
      commissionStoreValue, commissionVendorValue, commissionRepresentanteValue,
      vendorCommissionPaid: false, vendorCommissionPaidAt: null,
      representanteCommissionPaid: false, representanteCommissionPaidAt: null,
      status: 'orcamento',
      convertedAt: null,
    };
    const next = await mutateOrders(current => {
      if (isEdit) {
        const existing = current.find(o => o.id === editingOrderId);
        const finalOrder = { ...baseFields, numero: existing?.numero || generateOrderNumber(store, current), createdAt: existing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
        return current.map(o => o.id === editingOrderId ? finalOrder : o);
      }
      const finalOrder = { ...baseFields, numero: generateOrderNumber(store, current), createdAt: new Date().toISOString(), updatedAt: null };
      return [finalOrder, ...current];
    });
    const saved = next.find(o => o.id === newId);
    setLastOrder(saved); setCart([]); setCheckout({ nome: '', telefone: '', endereco: '', obs: '', descontoGeral: '' }); setEditingOrderId(null);
    setOrderSummaryBack('catalog');
    setScreen('orderSummary');
  };

  const startEditOrder = (order) => {
    setEditingOrderId(order.id);
    setCart(order.items.map(i => ({ productId: i.productId, qty: i.qty, discountPercent: i.discountPercent || 0 })));
    setCheckout({ nome: order.cliente?.nome || '', telefone: order.cliente?.telefone || '', endereco: order.cliente?.endereco || '', obs: order.cliente?.obs || '', descontoGeral: order.generalDiscountPercent ? String(order.generalDiscountPercent) : '' });
    setScreen('cart');
  };
  const cancelEdit = () => { setEditingOrderId(null); setCart([]); setCheckout({ nome: '', telefone: '', endereco: '', obs: '', descontoGeral: '' }); };

  const openOrderView = (order, backScreen) => {
    setLastOrder(order); setOrderSummaryBack(backScreen); setScreen('orderSummary');
  };

  const openGerenteVendorView = (vendorId, period, customFrom, customTo) => {
    setGerenteVendorView({ vendorId, period, customFrom, customTo });
    setScreen('gerenteVendorDetail');
  };

  const openRepStoreView = (storeId, period, customFrom, customTo) => {
    setRepStoreView({ storeId, period, customFrom, customTo });
    setScreen('repStoreDetail');
  };

  const convertToPedido = async (orderId) => {
    const now = new Date().toISOString();
    const next = await mutateOrders(current => current.map(o => o.id === orderId ? { ...o, status: 'pedido', convertedAt: now } : o));
    const updated = next.find(o => o.id === orderId);
    if (lastOrder && lastOrder.id === orderId && updated) setLastOrder(updated);
    if (updated) {
      await mutateNotifications(current => [...current, {
        id: uid(), storeId: updated.storeId, storeName: updated.storeName, orderId: updated.id,
        orderNumero: updated.numero, clienteNome: updated.cliente.nome, vendorName: updated.vendorName,
        total: updated.total, createdAt: now, readRep: false, readGer: false, readAdmin: false,
      }]);
      const phone = notifyPhoneForOrder(updated, stores, representantes, gerentes);
      if (phone) {
        const link = conversionWaLink(updated, phone);
        if (link) window.open(link, '_blank');
      }
      if (branding?.companyPhone) {
        const companyLink = conversionWaLink(updated, branding.companyPhone);
        if (companyLink) window.open(companyLink, '_blank');
      }
    }
  };

  const markCommissionPaid = async (orderId, field, paid) => {
    const now = paid ? new Date().toISOString() : null;
    const paidAtField = field === 'vendorCommissionPaid' ? 'vendorCommissionPaidAt' : 'representanteCommissionPaidAt';
    await mutateOrders(current => current.map(o => o.id === orderId ? { ...o, [field]: paid, [paidAtField]: now } : o));
  };

  const markNotificationsRead = async (storeIds, role) => {
    const field = role === 'rep' ? 'readRep' : role === 'ger' ? 'readGer' : 'readAdmin';
    await mutateNotifications(current => current.map(n => storeIds.includes(n.storeId) && !n[field] ? { ...n, [field]: true } : n));
  };

  const deleteOrder = async (orderId) => {
    await mutateOrders(current => current.filter(o => o.id !== orderId));
  };
  const deleteOrders = async (orderIds) => {
    const ids = new Set(orderIds);
    await mutateOrders(current => current.filter(o => !ids.has(o.id)));
  };

  const generatePDF = (order) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const titulo = order.status === 'pedido' ? 'Pedido' : 'Orçamento';
    let y = pdfHeader(doc, branding, `${titulo} nº ${order.numero || '—'} — ${order.storeName}`, [
      `Vendedor: ${order.vendorName}`,
      `Data: ${new Date(order.createdAt).toLocaleString('pt-BR')}`,
    ], 10);
    doc.setFontSize(10);
    doc.text(`Cliente: ${order.cliente.nome}`, 14, y); y += 6;
    if (order.cliente.telefone) { doc.text(`Telefone: ${order.cliente.telefone}`, 14, y); y += 6; }
    if (order.cliente.endereco) { doc.text(`Endereço: ${order.cliente.endereco}`, 14, y); y += 6; }
    y += 4;
    const itemCols = [
      { label: 'Produto', width: 68, maxChars: 36 },
      { label: 'Qtd', width: 26, align: 'right' },
      { label: 'Desc.', width: 18, align: 'right' },
      { label: 'Preço', width: 36, align: 'right' },
      { label: 'Subtotal', width: 30, align: 'right' },
    ];
    const rows = order.items.map(i => {
      const lineTotal = i.price * i.qty * (1 - (i.discountPercent || 0) / 100);
      return [i.name, itemQtyText(i), `${i.discountPercent || 0}%`, itemPriceText(i), currency(lineTotal)];
    });
    y = drawPdfTable(doc, 14, y, itemCols, rows);
    const specLines = order.items.map(packagingLine).filter(Boolean);
    if (specLines.length) {
      y += 3;
      doc.setFontSize(8);
      doc.setTextColor(120, 118, 110);
      specLines.forEach(line => {
        doc.text(line, 14, y); y += 5;
        if (y > 260) { doc.addPage(); y = 20; }
      });
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(10);
    }
    y += 6;
    const totalsLines = [`Subtotal: ${currency(order.subtotal)}`];
    if (order.descontoRevendaPercent) totalsLines.push(`Desconto revenda: ${order.descontoRevendaPercent}%`);
    if (order.generalDiscountPercent) totalsLines.push(`Desconto geral: ${order.generalDiscountPercent}%`);
    const totalWeight = orderTotalWeight(order);
    if (totalWeight > 0) totalsLines.push(`Peso total: ${totalWeight.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`);
    if (y + totalsLines.length * 6 + 16 > 280) { doc.addPage(); y = 20; }
    doc.setDrawColor(160, 157, 148);
    doc.line(14, y, 196, y);
    doc.setDrawColor(0, 0, 0);
    y += 6;
    doc.setFontSize(9);
    totalsLines.forEach(line => { doc.text(line, 196, y, { align: 'right' }); y += 5; });
    doc.setFont(undefined, 'bold');
    doc.setFontSize(12);
    doc.text(`TOTAL: ${currency(order.total)}`, 196, y, { align: 'right' });
    doc.setFont(undefined, 'normal');
    y += 6;
    if (order.cliente.obs) { y += 4; doc.setFontSize(9); doc.setTextColor(80, 78, 72); doc.text(`Obs: ${order.cliente.obs}`, 14, y); doc.setTextColor(0, 0, 0); }
    pdfFooterStamp(doc, branding);
    doc.save(`${titulo.toLowerCase()}-${(order.cliente.nome || 'cliente').replace(/\s+/g, '-').toLowerCase()}.pdf`);
  };

  const waLink = (order) => {
    const titulo = order.status === 'pedido' ? 'Pedido' : 'Orçamento';
    const lines = [
      `*${titulo} nº ${order.numero || '—'}*`,
      `Loja: ${order.storeName}`,
      `Vendedor: ${order.vendorName}`,
      `Valor: ${currency(order.total)}`,
      '',
      `Cliente: ${order.cliente.nome}${order.cliente.telefone ? ' - ' + order.cliente.telefone : ''}`,
      order.cliente.endereco ? `Endereço: ${order.cliente.endereco}` : null,
      '',
      ...order.items.map(i => {
        const lineTotal = i.price * i.qty * (1 - (i.discountPercent || 0) / 100);
        const descTxt = i.discountPercent ? ` (desc. ${i.discountPercent}%)` : '';
        const pkg = packagingLine(i);
        return `${itemQtyText(i)} - ${i.name}${descTxt} - ${currency(lineTotal)}${pkg ? ' [' + pkg + ']' : ''}`;
      }),
      '',
      order.descontoRevendaPercent ? `Desconto revenda: ${order.descontoRevendaPercent}%` : null,
      order.generalDiscountPercent ? `Desconto geral: ${order.generalDiscountPercent}%` : null,
      orderTotalWeight(order) > 0 ? `Peso total: ${orderTotalWeight(order).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg` : null,
      `*Total: ${currency(order.total)}*`,
      order.cliente.obs ? `Obs: ${order.cliente.obs}` : null,
    ].filter(Boolean).join('\n');
    return `https://wa.me/?text=${encodeURIComponent(lines)}`;
  };

  if (!ready) return <div style={{ padding: 40, fontFamily: 'sans-serif' }}>Carregando…</div>;

  const productForQtyPrompt = qtyPromptProductId ? products.find(p => p.id === qtyPromptProductId) : null;
  const existingQtyForPrompt = qtyPromptProductId ? (cart.find(i => i.productId === qtyPromptProductId)?.qty || 1) : 1;

  return (
    <div className="app-root">
      <style>{STYLES}</style>
      {screen === 'login' && (
        <LoginScreen {...{ loginTab, setLoginTab, stores, storeVendors, loginStoreId, setLoginStoreId, loginVendorId, setLoginVendorId, loginPin, setLoginPin, doVendorLogin, doVendorSignup, doGerenteSignup, representantes, loginRepId, setLoginRepId, loginRepPin, setLoginRepPin, doRepresentanteLogin, gerentes, loginGerId, setLoginGerId, loginGerPin, setLoginGerPin, doGerenteLogin, adminPinInput, setAdminPinInput, doAdminLogin, loginError, setLoginError, branding }} />
      )}
      {screen === 'catalog' && currentVendor && (
        <>
          <CatalogScreen {...{ currentVendor, stores, products, activeCategory, setActiveCategory, search, setSearch, onAddClick: setQtyPromptProductId, cartCount, cartTotal, setScreen, logout, refreshAll, refreshing }} />
          {productForQtyPrompt && (
            <QuantityModal product={productForQtyPrompt} initialQty={existingQtyForPrompt} onConfirm={(qty) => confirmQuantity(productForQtyPrompt.id, qty)} onClose={() => setQtyPromptProductId(null)} />
          )}
        </>
      )}
      {screen === 'cart' && (
        <CartScreen {...{ cartDetailed, setQty: (id, qty) => confirmQuantity(id, qty), setItemDiscount, removeFromCart, cartSubtotal, setScreen, editingOrderId, cancelEdit }} />
      )}
      {screen === 'checkout' && (
        <CheckoutScreen {...{ checkout, setCheckout, cartSubtotal, descontoRevendaPercent, afterResale, generalDiscountPercent, cartTotal, salvarOrcamento, setScreen, editingOrderId, cancelEdit }} />
      )}
      {screen === 'orderSummary' && lastOrder && (
        <OrderSummaryScreen {...{ order: lastOrder, waLink, setScreen, generatePDF, pdfLibReady, convertToPedido, backScreen: orderSummaryBack, onEdit: startEditOrder, branding, stores, representantes, gerentes }} />
      )}
      {screen === 'quotes' && currentVendor && (
        <QuotesScreen {...{ orders: orders.filter(o => o.vendorId === currentVendor.id), convertToPedido, setScreen, onOpenOrder: (o) => openOrderView(o, 'quotes') }} />
      )}
      {screen === 'myOrders' && currentVendor && (
        <MyOrdersScreen {...{ orders: orders.filter(o => o.vendorId === currentVendor.id), setScreen, onOpenOrder: (o) => openOrderView(o, 'myOrders') }} />
      )}
      {screen === 'myReport' && currentVendor && (
        <MyReportScreen {...{ orders: orders.filter(o => o.vendorId === currentVendor.id), setScreen, pdfLibReady, onOpenOrder: (o) => openOrderView(o, 'myReport'), branding }} />
      )}
      {screen === 'repDashboard' && currentRepresentante && (
        <RepresentanteScreen {...{ currentRepresentante, stores, vendors, orders, logout, refreshAll, refreshing, pdfLibReady, onOpenOrder: (o) => openOrderView(o, 'repDashboard'), branding, setScreen, metas, notifications, markNotificationsRead, onSelectStore: openRepStoreView }} />
      )}
      {screen === 'repStoreDetail' && currentRepresentante && repStoreView && (
        <RepStoreDetailScreen {...{
          currentRepresentante, stores, orders, setScreen, pdfLibReady, branding,
          storeId: repStoreView.storeId,
          initialPeriod: repStoreView.period,
          initialCustomFrom: repStoreView.customFrom,
          initialCustomTo: repStoreView.customTo,
          onOpenOrder: (o) => openOrderView(o, 'repStoreDetail'),
        }} />
      )}
      {screen === 'gerenteDashboard' && currentGerente && (
        <GerenteScreen {...{ currentGerente, stores, vendors, orders, logout, refreshAll, refreshing, pdfLibReady, onOpenOrder: (o) => openOrderView(o, 'gerenteDashboard'), branding, setScreen, onSelectVendor: openGerenteVendorView, metas, notifications, markNotificationsRead }} />
      )}
      {screen === 'gerenteVendorDetail' && currentGerente && gerenteVendorView && (
        <GerenteVendorDetailScreen {...{
          currentGerente, stores, vendors, orders, setScreen, pdfLibReady, branding,
          vendorId: gerenteVendorView.vendorId,
          initialPeriod: gerenteVendorView.period,
          initialCustomFrom: gerenteVendorView.customFrom,
          initialCustomTo: gerenteVendorView.customTo,
          onOpenOrder: (o) => openOrderView(o, 'gerenteVendorDetail'),
        }} />
      )}
      {screen === 'vendorConfig' && currentVendor && (
        <ChangePinScreen title="PIN de acesso do vendedor" currentPin={currentVendor.pin} onSave={updateMyVendorPin} setScreen={setScreen} backScreen="catalog" />
      )}
      {screen === 'repConfig' && currentRepresentante && (
        <ChangePinScreen title="PIN de acesso do representante" currentPin={currentRepresentante.pin} onSave={updateMyRepresentantePin} setScreen={setScreen} backScreen="repDashboard" />
      )}
      {screen === 'gerConfig' && currentGerente && (
        <ChangePinScreen title="PIN de acesso do gerente" currentPin={currentGerente.pin} onSave={updateMyGerentePin} setScreen={setScreen} backScreen="gerenteDashboard" />
      )}
      {screen === 'admin' && (
        <AdminScreen {...{ stores, vendors, representantes, gerentes, products, orders, metas, notifications, markNotificationsRead, updateStores: mutateStores, updateVendors: mutateVendors, updateRepresentantes: mutateRepresentantes, updateGerentes: mutateGerentes, updateMetas: mutateMetas, saveProduct, deleteProductById, productOptions, addProductOption, categoryApi, adminTab, setAdminTab, adminPin, updateAdminPin: mutateAdminPin, branding, updateBranding, setScreen, pdfLibReady, convertToPedido, deleteOrder, deleteOrders, markCommissionPaid, refreshAll, refreshing, logout, onOpenOrder: (o) => openOrderView(o, 'admin') }} />
      )}
    </div>
  );
}

function ChangePinScreen({ title, currentPin, onSave, setScreen, backScreen }) {
  const [pin, setPin] = useState(currentPin || '');
  const [saved, setSaved] = useState(false);
  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen(backScreen)} title="Voltar"><ArrowLeft size={18} /></button>
        <div className="topbar-title">Configurações</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="form-stack pad">
        <p className="hint">{title}</p>
        <label>Seu PIN
          <input value={pin} onChange={e => { setPin(e.target.value); setSaved(false); }} maxLength={6} inputMode="numeric" placeholder="Ex: 1234" />
        </label>
        <button className="btn-primary" onClick={() => { onSave(pin); setSaved(true); }}>Salvar PIN</button>
        {saved && <p className="hint">PIN atualizado! Use o novo PIN no próximo login.</p>}
      </div>
    </div>
  );
}

function QuantityModal({ product, initialQty, onConfirm, onClose }) {
  const unit = productUnit(product);
  const decimal = unit !== 'un';
  const [qty, setQty] = useState(String(initialQty || 1).replace('.', ','));
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);
  const confirm = () => {
    const raw = String(qty).replace(',', '.');
    const n = decimal ? Math.round((parseFloat(raw) || 0) * 100) / 100 : parseInt(raw, 10) || 0;
    onConfirm(Math.max(0, n));
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <div className="modal-title">{product.name}</div>
        <div className="modal-sub">{currency(product.price)} / {unitShort(unit)} · quantidade em {unitShort(unit)}</div>
        <input ref={inputRef} type={decimal ? 'text' : 'number'} inputMode={decimal ? 'decimal' : 'numeric'} min="0" className="modal-qty-input" value={qty}
          onChange={e => setQty(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') confirm(); }} />
        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={confirm}>Adicionar</button>
        </div>
      </div>
    </div>
  );
}

function InstallBanner() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('installBannerHidden') === '1'; } catch (e) { return false; } });
  const [promptEvt, setPromptEvt] = useState(null);
  const [installed, setInstalled] = useState(false);
  const standalone = typeof window !== 'undefined' && ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isIOSSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|FBAN|FBAV|Instagram|WhatsApp/i.test(ua);
  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setPromptEvt(e); };
    const onInstalled = () => { setInstalled(true); setPromptEvt(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  const hide = () => { setHidden(true); try { localStorage.setItem('installBannerHidden', '1'); } catch (e) {} };
  if (standalone || installed || hidden) return null;
  if (!promptEvt && !isIOS) return null;
  const doInstall = async () => {
    try { promptEvt.prompt(); await promptEvt.userChoice; } catch (e) { console.error(e); }
    setPromptEvt(null);
  };
  return (
    <div className="install-banner">
      <div className="install-banner-text">
        <strong>Instale o app no seu celular</strong>
        {promptEvt && <span>Fica na tela inicial, como um aplicativo.</span>}
        {!promptEvt && isIOSSafari && <span>Toque em <b>Compartilhar</b> (quadrado com seta) e depois em <b>Adicionar à Tela de Início</b>.</span>}
        {!promptEvt && isIOS && !isIOSSafari && <span>Abra este link no <b>Safari</b> para instalar: toque em Compartilhar e depois em Adicionar à Tela de Início.</span>}
      </div>
      <div className="install-banner-actions">
        {promptEvt && <button type="button" className="btn-primary small" onClick={doInstall}>Instalar</button>}
        <button type="button" className="btn-secondary small" onClick={hide}>Agora não</button>
      </div>
    </div>
  );
}

function LoginScreen({ loginTab, setLoginTab, stores, storeVendors, loginStoreId, setLoginStoreId, loginVendorId, setLoginVendorId, loginPin, setLoginPin, doVendorLogin, doVendorSignup, doGerenteSignup, representantes, loginRepId, setLoginRepId, loginRepPin, setLoginRepPin, doRepresentanteLogin, gerentes, loginGerId, setLoginGerId, loginGerPin, setLoginGerPin, doGerenteLogin, adminPinInput, setAdminPinInput, doAdminLogin, loginError, setLoginError, branding }) {
  const switchTab = (tab) => { setLoginTab(tab); setLoginError(''); setSignupMode(false); setSignupDone(false); };
  const [signupMode, setSignupMode] = useState(false);
  const [signupDone, setSignupDone] = useState(false);
  const [signup, setSignup] = useState({ name: '', storeId: '', pin: '' });
  const [signupBusy, setSignupBusy] = useState(false);
  const [signupError, setSignupError] = useState('');
  const sendSignup = async () => {
    setSignupBusy(true); setSignupError('');
    const r = await (loginTab === 'ger' ? doGerenteSignup : doVendorSignup)(signup);
    setSignupBusy(false);
    if (r.ok) { setSignupDone(true); setSignup({ name: '', storeId: '', pin: '' }); } else setSignupError(r.error);
  };
  return (
    <div className="screen-center">
      <div className="login-card">
        <div className="login-header">
          {branding?.logo ? <img src={branding.logo} alt="" className="login-logo" /> : <div className="tile-mark" aria-hidden="true"><span></span><span></span><span></span><span></span></div>}
          <h1>Catálogo de Revestimentos</h1>
          <p>Acesso para consultores de vendas</p>
        </div>
        <InstallBanner />
        <div className="tabs login-tabs">
          <button className={loginTab === 'vendor' ? 'tab active' : 'tab'} onClick={() => switchTab('vendor')}><User size={20} /><span>Vendedor</span></button>
          <button className={loginTab === 'rep' ? 'tab active' : 'tab'} onClick={() => switchTab('rep')}><Handshake size={20} /><span>Representante</span></button>
          <button className={loginTab === 'ger' ? 'tab active' : 'tab'} onClick={() => switchTab('ger')}><Briefcase size={20} /><span>Gerente</span></button>
          <button className={loginTab === 'admin' ? 'tab active' : 'tab'} onClick={() => switchTab('admin')}><ShieldCheck size={20} /><span>Admin</span></button>
        </div>
        {loginTab === 'vendor' && !signupMode && (
          <div className="form-stack">
            <label>Loja
              <select value={loginStoreId} onChange={e => { setLoginStoreId(e.target.value); setLoginVendorId(''); }}>
                <option value="">Selecione a loja</option>
                {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label>Vendedor
              <select value={loginVendorId} onChange={e => setLoginVendorId(e.target.value)} disabled={!loginStoreId}>
                <option value="">Selecione o vendedor</option>
                {storeVendors.map(v => <option key={v.id} value={v.id}>{v.name}{v.status === 'pendente' ? ' (aguardando aprovação)' : ''}</option>)}
              </select>
            </label>
            <label>PIN
              <input type="password" inputMode="numeric" maxLength={6} value={loginPin} onChange={e => setLoginPin(e.target.value)} placeholder="••••" />
            </label>
            {loginError && <div className="error">{loginError}</div>}
            <button className="btn-primary" onClick={doVendorLogin}>Entrar</button>
            <button type="button" className="btn-secondary" onClick={() => { setSignupMode(true); setSignupDone(false); setSignupError(''); setLoginError(''); }}>Primeiro acesso? Cadastre-se</button>
            {stores.length === 0 && <p className="hint">Nenhuma loja cadastrada ainda. Peça ao administrador para configurar o catálogo.</p>}
          </div>
        )}
        {(loginTab === 'vendor' || loginTab === 'ger') && signupMode && (
          <div className="form-stack">
            {signupDone ? (
              <>
                <p className="hint"><strong>Cadastro enviado!</strong> A TSX vai conferir e aprovar o seu acesso. Depois da aprovação, é só voltar, {loginTab === 'ger' ? 'escolher o seu nome' : 'escolher a sua loja, o seu nome'} e entrar com o PIN que você criou.</p>
                <button className="btn-primary" onClick={() => { setSignupMode(false); setSignupDone(false); }}>Voltar para o login</button>
              </>
            ) : (
              <>
                <label>Loja
                  <select value={signup.storeId} onChange={e => setSignup({ ...signup, storeId: e.target.value })}>
                    <option value="">Selecione a loja</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label>Seu nome
                  <input value={signup.name} onChange={e => setSignup({ ...signup, name: e.target.value })} placeholder="Ex: Maria Souza" />
                </label>
                <label>Crie um PIN (4 a 6 números)
                  <input type="password" inputMode="numeric" maxLength={6} value={signup.pin} onChange={e => setSignup({ ...signup, pin: e.target.value.replace(/\D/g, '') })} placeholder="••••" />
                </label>
                {signupError && <div className="error">{signupError}</div>}
                <button className="btn-primary" disabled={signupBusy} onClick={sendSignup}>{signupBusy ? 'Enviando…' : 'Enviar cadastro'}</button>
                <button type="button" className="btn-secondary" onClick={() => { setSignupMode(false); setSignupError(''); }}>Já tenho cadastro, voltar</button>
                <p className="hint">Seu acesso é liberado depois que a TSX aprovar o cadastro.</p>
              </>
            )}
          </div>
        )}
        {loginTab === 'rep' && (
          <div className="form-stack">
            <label>Representante
              <select value={loginRepId} onChange={e => setLoginRepId(e.target.value)}>
                <option value="">Selecione seu nome</option>
                {representantes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            <label>PIN
              <input type="password" inputMode="numeric" maxLength={6} value={loginRepPin} onChange={e => setLoginRepPin(e.target.value)} placeholder="••••" />
            </label>
            {loginError && <div className="error">{loginError}</div>}
            <button className="btn-primary" onClick={doRepresentanteLogin}>Entrar</button>
          </div>
        )}
        {loginTab === 'ger' && !signupMode && (
          <div className="form-stack">
            <label>Gerente
              <select value={loginGerId} onChange={e => setLoginGerId(e.target.value)}>
                <option value="">Selecione seu nome</option>
                {gerentes.map(g => <option key={g.id} value={g.id}>{g.name}{g.status === 'pendente' ? ' (aguardando aprovação)' : ''}</option>)}
              </select>
            </label>
            <label>PIN
              <input type="password" inputMode="numeric" maxLength={6} value={loginGerPin} onChange={e => setLoginGerPin(e.target.value)} placeholder="••••" />
            </label>
            {loginError && <div className="error">{loginError}</div>}
            <button className="btn-primary" onClick={doGerenteLogin}>Entrar</button>
            <button type="button" className="btn-secondary" onClick={() => { setSignupMode(true); setSignupDone(false); setSignupError(''); setLoginError(''); }}>Primeiro acesso? Cadastre-se</button>
          </div>
        )}
        {loginTab === 'admin' && (
          <div className="form-stack">
            <label>PIN de administrador
              <input type="password" inputMode="numeric" value={adminPinInput} onChange={e => setAdminPinInput(e.target.value)} placeholder="••••" />
            </label>
            {loginError && <div className="error">{loginError}</div>}
            <button className="btn-primary" onClick={doAdminLogin}>Entrar como administrador</button>
            <p className="hint">PIN padrão: 1234 (altere depois em Configurações).</p>
          </div>
        )}
      </div>
    </div>
  );
}

function productSpecsLine(p) {
  const parts = [];
  if (p.tamanho) parts.push(p.tamanho);
  if (p.acabamento) parts.push(p.acabamento);
  if (p.cor) parts.push(p.cor);
  if (p.peso) parts.push(`${p.peso} kg`);
  if (p.caixaNaoSeAplica) parts.push('Caixa: não se aplica');
  else if (p.qtdCaixa) parts.push(`${p.qtdCaixa}/cx`);
  if (p.qtdEmbalagem) parts.push(`${p.qtdEmbalagem}/emb.`);
  return parts.join(' · ');
}

const UNIT_OPTIONS = [
  { value: 'm2', label: 'm² (metro quadrado)', short: 'm²' },
  { value: 'ml', label: 'm linear (metro linear)', short: 'm linear' },
  { value: 'un', label: 'Unidade', short: 'un.' },
];
// Para produtos antigos (sem unidade escolhida): cubas e seixos = unidade, bordas = metro linear, o resto = m².
function guessUnit(p) {
  const t = `${p?.category || ''} ${p?.name || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (t.includes('CUBA') || t.includes('SEIXO')) return 'un';
  if (t.includes('BORDA')) return 'ml';
  return 'm2';
}
function productUnit(p) { return (p && p.unidade) || guessUnit(p); }
function unitShort(u) { return UNIT_OPTIONS.find(o => o.value === u)?.short || ''; }
function fmtQty(q) { return Number(q || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
// Pedidos/orçamentos antigos não guardaram a unidade: nesse caso deduz pelo nome do item.
function itemUnitShort(i) { return unitShort(i.unidade || guessUnit({ name: i.name })); }
function itemQtyText(i) { return `${fmtQty(i.qty)} ${itemUnitShort(i)}`; }
function itemPriceText(i) { return `${currency(i.price)}/${itemUnitShort(i)}`; }

// ---- Catálogo completo em PDF (gerado na hora com os produtos cadastrados; estilo editorial TSX) ----
const __catalogData = { products: [], branding: {} };
const CAT_C = { logo: [177, 176, 156], dark: [85, 84, 67], mid: [108, 107, 86], sup: [118, 117, 95], bg: [246, 246, 242], txt: [59, 59, 51], panel: [232, 232, 224], line: [214, 214, 202], white: [246, 246, 242] };
const CAT_ACCENTS = {
  cimenticio: 'cimentício', cimenticia: 'cimentícia', cimenticias: 'cimentícias', termico: 'térmico', pagina: 'página', unitario: 'unitário', antiderrapante: 'antiderrapante', travertino: 'travertino', cimenticios: 'cimentícios', ceramica: 'cerâmica', ceramicas: 'cerâmicas', ceramico: 'cerâmico', ceramicos: 'cerâmicos',
  atermico: 'atérmico', atermicos: 'atérmicos', marmore: 'mármore', marmores: 'mármores', ardosia: 'ardósia', sao: 'são', tome: 'tomé',
  goias: 'goiás', acabamento: 'acabamento', rustico: 'rústico', rusticos: 'rústicos', rustica: 'rústica', polido: 'polido', pedra: 'pedra',
  mosaico: 'mosaico', decorativo: 'decorativo', hidraulico: 'hidráulico', calcario: 'calcário', calcareo: 'calcáreo', agua: 'água',
  basalto: 'basalto', quartzito: 'quartzito', codigo: 'código', unico: 'único', ceramicas: 'cerâmicas', porcelanato: 'porcelanato',
};
function catSafe(s) {
  return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\u0020-\u00ff\u2026\u2013\u2014]/g, '').replace(/\s+/g, ' ').trim();
}
function catNoAccent(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function catMeasure(v) {
  const t = catSafe(v);
  if (!t) return '';
  if (/\d\s*x\s*\d/i.test(t)) return t.toLowerCase().replace(/\s*x\s*/g, ' × ').replace(/(\d)\s*(cm|mm|m)\b/g, '$1 $2').replace(/(\d)(cm|mm|m)$/, '$1 $2');
  return t;
}
function catNiceName(raw) {
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'para', 'a', 'o']);
  const exp = { 'tij.': 'Tijolinho', tij: 'Tijolinho', 'ciment.': 'Cimentício', ciment: 'Cimentício' };
  return catSafe(raw).split(' ').map((w, i) => {
    const lw = w.toLowerCase();
    if (exp[lw]) return exp[lw];
    if (/\d\s*x\s*\d/i.test(w) || /^\d+([.,]\d+)?(cm|mm|m)$/i.test(w)) return catMeasure(w).replace(/ /g, '\u00a0');
    if (/\d/.test(w)) return w;
    if (i > 0 && small.has(lw)) return lw;
    const acc = CAT_ACCENTS[catNoAccent(lw)] || lw;
    return acc.charAt(0).toUpperCase() + acc.slice(1);
  }).join(' ');
}
function catFmtNum(n) { return Number(String(n).replace(',', '.')).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
function catSpecs(p) {
  const out = [];
  if (p.tamanho) { const m = catMeasure(p.tamanho); out.push(['MEDIDA', /[a-zA-Z]/.test(m) ? m : `${m} cm`]); }
  if (p.acabamento) out.push(['ACABAMENTO', catSafe(p.acabamento)]);
  if (p.cor) out.push(['COR', catSafe(p.cor)]);
  if (p.peso && Number(String(p.peso).replace(',', '.'))) out.push(['PESO', `${catFmtNum(p.peso)} kg`]);
  if (!p.caixaNaoSeAplica && p.qtdCaixa) out.push(['POR CAIXA', `${p.qtdCaixa} ${Number(p.qtdCaixa) === 1 ? 'peça' : 'peças'}`]);
  if (p.qtdEmbalagem) out.push(['POR EMBALAGEM', `${p.qtdEmbalagem} ${Number(p.qtdEmbalagem) === 1 ? 'peça' : 'peças'}`]);
  return out.slice(0, 4);
}
// Recorta a foto no formato do quadro (centralizada), reduz o tamanho e, se pedido, escurece (para as páginas de abertura).
function catPrepImage(src, ratio, maxW = 700, darken = 0) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const iw = img.naturalWidth, ih = img.naturalHeight;
        if (!iw || !ih) return resolve(null);
        let sw = iw, sh = iw / ratio;
        if (sh > ih) { sh = ih; sw = ih * ratio; }
        const sx = (iw - sw) / 2, sy = (ih - sh) / 2;
        const cw = Math.min(maxW, Math.round(sw)), ch = Math.max(1, Math.round(cw / ratio));
        const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        if (darken > 0) { ctx.fillStyle = `rgba(42,41,32,${darken})`; ctx.fillRect(0, 0, cw, ch); }
        resolve(cv.toDataURL('image/jpeg', 0.9));
      } catch (e) { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function buildCatalogPdf({ products, branding, withPrice, prepImage = catPrepImage, onProgress }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, LM = 24, RM = 198, CW = RM - LM;
  const C = CAT_C;
  const fill = c => doc.setFillColor(c[0], c[1], c[2]);
  const ink = c => doc.setTextColor(c[0], c[1], c[2]);
  const stroke = c => doc.setDrawColor(c[0], c[1], c[2]);
  // Tudo em negrito, para ler melhor.
  const font = (f, s, size) => { doc.setFont(f, s === 'italic' ? 'bolditalic' : 'bold'); doc.setFontSize(size); };
  const sp = (s, x, y, cs = 0, align = 'left') => {
    const w = doc.getTextWidth(s) + cs * Math.max(s.length - 1, 0);
    const xx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    if (cs && doc.setCharSpace) { doc.setCharSpace(cs); doc.text(s, xx, y); doc.setCharSpace(0); } else doc.text(s, xx, y);
  };
  const clipTo = (s, maxW) => { let t = s; while (t.length > 1 && doc.getTextWidth(t) > maxW) t = t.slice(0, -1); return t === s ? s : t.trimEnd() + '…'; };

  // ---- agrupar produtos por categoria (piscinas por último) ----
  const isPiscina = (c) => /PISCINA/i.test(catNoAccent(c));
  const ptSort = (a, b) => (a || '').localeCompare(b || '', 'pt-BR', { sensitivity: 'base' });
  const groups = new Map();
  // Categorias escritas de jeitos parecidos (com/sem acento, maiúscula/minúscula, singular/plural) viram uma só.
  const catKey = (c) => catNoAccent(c || 'Outros').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)).join(' ');
  products.filter(p => p.active !== false && p.name).forEach(p => {
    const key = catKey(p.category);
    const raw = (p.category || 'Outros').trim();
    if (!groups.has(key)) groups.set(key, { raw, items: [], names: new Map() });
    const g = groups.get(key);
    g.items.push(p);
    g.names.set(raw, (g.names.get(raw) || 0) + 1);
    // o nome mais usado (e, no empate, o que tem acento) é o que aparece no catálogo
    g.raw = [...g.names.entries()].sort((a, b) => (b[1] - a[1]) || (/[^\u0000-\u007f]/.test(b[0]) - /[^\u0000-\u007f]/.test(a[0])))[0][0];
  });
  const cats = [...groups.values()].sort((a, b) => (isPiscina(a.raw) - isPiscina(b.raw)) || ptSort(a.raw, b.raw));
  cats.forEach(c => c.items.sort((a, b) => ptSort(a.name, b.name)));
  const total = cats.reduce((n, c) => n + c.items.length, 0);
  if (!total) throw new Error('Nenhum produto ativo para o catálogo.');

  // ---- fotos: preparadas uma a uma (recorte + redução), com progresso ----
  const PH_W = 94, PH_H = 62;
  let done = 0;
  const imgOf = new Map();
  for (const c of cats) {
    for (const p of c.items) {
      if (p.photo) imgOf.set(p.id, await prepImage(p.photo, PH_W / PH_H, 1000, 0));
      done++; if (onProgress) onProgress(done, total);
    }
  }
  const heroSrc = (c) => (c ? (c.items.find(p => p.photo) || {}).photo : null);

  // ---- logo ----
  const logoSrc = branding?.logoPdf || branding?.logo;
  const logoW0 = branding?.logoPdf ? branding.logoPdfW : branding?.logoW;
  const logoH0 = branding?.logoPdf ? branding.logoPdfH : branding?.logoH;
  const logoRatio = (logoW0 && logoH0) ? logoH0 / logoW0 : 0.27;
  const drawLogo = (cx, y, w) => {
    if (logoSrc) {
      const h = Math.min(w * logoRatio, w * 0.6);
      try { doc.addImage(logoSrc, 'PNG', cx - w / 2, y, w, h); } catch (e) { /* ignora imagem inválida */ }
      return h;
    }
    font('times', 'normal', 22); ink(C.dark); sp(catSafe(branding?.companyName || 'TSX Revestimentos'), cx, y + 8, 0, 'center');
    return 10;
  };
  const contactLine = `@tsxrevestimentos  ·  ${catSafe(branding?.companyPhone || '(85) 99639-7643')}`;
  const base = () => { fill(C.bg); doc.rect(0, 0, W, H, 'F'); fill(C.logo); doc.rect(0, 0, 7, H, 'F'); };

  // ---- capa: logo e título centralizados na página, sem foto ----
  base();
  const cx0 = (W + 7) / 2;
  const logoW = 72;
  const logoH = logoSrc ? Math.min(logoW * logoRatio, logoW * 0.6) : 10;
  const blockH = logoH + 17 + 9 + 9;
  const capaY = H / 2 - blockH / 2;
  const lh = drawLogo(cx0, capaY, logoW);
  font('times', 'normal', 34); ink(C.dark); sp('Catálogo de Produtos', cx0, capaY + lh + 17, 0, 'center');
  const mes = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  font('helvetica', 'normal', 9.5); ink(C.sup); sp(catSafe(mes).toUpperCase(), cx0, capaY + lh + 27, 2, 'center');
  stroke(C.logo); doc.setLineWidth(0.3); doc.line(cx0 - 14, H - 20, cx0 + 14, H - 20);
  font('helvetica', 'normal', 8.5); ink(C.mid); sp(contactLine, cx0, H - 13, 1.4, 'center');

  // ---- página do índice (reservada; preenchida no final, quando já sabemos os números das páginas) ----
  doc.addPage();
  const indexPage = doc.internal.getNumberOfPages();
  const footerPages = [indexPage];
  const catPages = [];

  const pageHeader = (label) => {
    font('helvetica', 'normal', 8); ink(C.mid); sp(label, LM, 17, 1.8);
    stroke(C.line); doc.setLineWidth(0.3); doc.line(LM, 21, RM, 21);
  };

  for (let ci = 0; ci < cats.length; ci++) {
    const c = cats[ci];
    const catName = catNiceName(c.raw);
    // ---- abertura da categoria: página escura, só com número, nome e quantidade ----
    doc.addPage();
    catPages.push(doc.internal.getNumberOfPages());
    fill(C.dark); doc.rect(0, 0, W, H, 'F');
    fill(C.logo); doc.rect(0, 0, 7, H, 'F');
    font('helvetica', 'normal', 11); ink(C.logo); sp(String(ci + 1).padStart(2, '0'), LM, 118, 3);
    stroke(C.logo); doc.setLineWidth(0.6); doc.line(LM, 124, LM + 18, 124);
    font('times', 'normal', 46); ink(C.white);
    const tl = doc.splitTextToSize(catName, 160);
    tl.slice(0, 3).forEach((ln, k) => doc.text(ln, LM, 146 + k * 19));
    font('times', 'italic', 16); ink([225, 225, 214]);
    const n = c.items.length;
    doc.text(`${n} ${n === 1 ? 'produto' : 'produtos'}`, LM, 146 + Math.min(tl.length, 3) * 19 + 2);

    // ---- produtos: 3 por página, foto alternando esquerda/direita ----
    const ROW0 = 32, PITCH = 84;
    for (let i = 0; i < c.items.length; i++) {
      const slot = i % 3;
      if (slot === 0) {
        doc.addPage(); base(); footerPages.push(doc.internal.getNumberOfPages());
        pageHeader(catName.toUpperCase());
      }
      const p = c.items[i];
      const y = ROW0 + slot * PITCH;
      const left = (i % 2 === 0);
      const px = left ? LM : RM - PH_W;
      const tx = left ? LM + PH_W + 12 : LM;
      const tw = CW - PH_W - 12;
      // moldura deslocada (efeito editorial)
      stroke(C.logo); doc.setLineWidth(0.3);
      doc.rect(px + (left ? 2.2 : -2.2), y + 2.2, PH_W, PH_H, 'S');
      const d = imgOf.get(p.id);
      if (d) {
        try { doc.addImage(d, 'JPEG', px, y, PH_W, PH_H); } catch (e) { fill(C.panel); doc.rect(px, y, PH_W, PH_H, 'F'); }
      } else {
        fill(C.panel); doc.rect(px, y, PH_W, PH_H, 'F');
        font('helvetica', 'normal', 8); ink(C.sup); sp('IMAGEM EM BREVE', px + PH_W / 2, y + PH_H / 2 + 1, 2, 'center');
      }
      // texto
      font('helvetica', 'normal', 7.4); ink(C.mid); sp(catName.toUpperCase(), tx, y + 5, 1.8);
      const nm = catNiceName(p.name);
      let nSize = 19, nLH = 8;
      font('times', 'normal', nSize);
      let nl = doc.splitTextToSize(nm, tw);
      if (nl.length > 2) { nSize = 16.5; nLH = 7; font('times', 'normal', nSize); nl = doc.splitTextToSize(nm, tw); }
      if (nl.length > 2) { nl = [nl[0], clipTo(nl.slice(1).join(' '), tw)]; }
      ink(C.dark);
      nl.forEach((ln, k) => doc.text(ln, tx, y + 14 + k * nLH));
      const ry = y + 14 + (nl.length - 1) * nLH + 4.5;
      stroke(C.logo); doc.setLineWidth(0.5); doc.line(tx, ry, tx + 12, ry);
      const allSpecs = catSpecs(p);
      let sy = ry + 8;
      const specs = allSpecs.filter((_, k) => sy + k * 7.2 <= y + PH_H - 10);
      specs.forEach(([lab, val]) => {
        font('helvetica', 'normal', 6.6); ink(C.sup); sp(lab, tx, sy, 1.2);
        font('helvetica', 'normal', 9.6); ink(C.txt);
        const v = clipTo(val, tw - 31);
        doc.text(v, tx + tw, sy, { align: 'right' });
        stroke(C.line); doc.setLineWidth(0.2); doc.line(tx, sy + 2, tx + tw, sy + 2);
        sy += 7.2;
      });
      if (withPrice && Number(p.price) > 0) {
        const un = unitShort(productUnit(p));
        const pr = currency(p.price).replace(/\u00a0/g, ' ');
        const py = y + PH_H - 1;
        font('times', 'normal', 19); ink(C.dark); doc.text(pr, tx, py);
        const pw = doc.getTextWidth(pr);
        if (un) { font('times', 'italic', 11.5); ink(C.mid); doc.text(`/ ${un}`, tx + pw + 1.8, py); }
      }
    }
  }

  // ---- índice ----
  doc.setPage(indexPage); base();
  font('times', 'normal', 34); ink(C.dark); doc.text('Índice', LM, 40);
  stroke(C.logo); doc.setLineWidth(0.5); doc.line(LM, 46, LM + 14, 46);
  let iy = 66;
  cats.forEach((c, ci) => {
    font('helvetica', 'normal', 9); ink(C.sup); sp(String(ci + 1).padStart(2, '0'), LM, iy, 2);
    font('times', 'normal', 19); ink(C.dark); doc.text(clipTo(catNiceName(c.raw), 100), LM + 14, iy + 0.5);
    font('times', 'italic', 12.5); ink(C.mid); doc.text(`${c.items.length} ${c.items.length === 1 ? 'produto' : 'produtos'}`, RM - 18, iy + 0.5, { align: 'right' });
    font('helvetica', 'normal', 10.5); ink(C.txt); doc.text(String(catPages[ci]), RM, iy + 0.5, { align: 'right' });
    stroke(C.line); doc.setLineWidth(0.2); doc.line(LM, iy + 4, RM, iy + 4);
    iy += 13;
  });
  font('helvetica', 'normal', 8.5); ink(C.mid); sp(contactLine, LM, 262, 1.4);
  if (withPrice) { font('times', 'italic', 11); ink(C.mid); doc.text('Valores sujeitos a alteração sem aviso prévio.', LM, 269); }

  // ---- rodapé das páginas de conteúdo ----
  footerPages.forEach(pg => {
    doc.setPage(pg);
    stroke(C.line); doc.setLineWidth(0.3); doc.line(LM, 284, RM, 284);
    if (branding?.footerText) { font('times', 'italic', 10.5); ink(C.mid); doc.text(clipTo(catSafe(branding.footerText), 120), LM, 290); }
    font('helvetica', 'normal', 7.5); ink(C.sup); sp(`TSX REVESTIMENTOS  ·  ${pg}`, RM, 290, 1.4, 'right');
  });
  doc.setPage(1);
  return doc;
}

function CatalogDownloadItems({ variant = 'menu', onDone }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const run = async (withPrice) => {
    if (busy) return;
    if (!window.jspdf) { window.alert('O gerador de PDF ainda está carregando (precisa de internet). Aguarde alguns segundos e tente de novo.'); return; }
    const { products, branding } = __catalogData;
    if (!products || products.filter(p => p.active !== false).length === 0) { window.alert('Não há produtos no catálogo para gerar o PDF.'); return; }
    setBusy(withPrice ? 'com' : 'sem'); setMsg('Preparando… 0%');
    try {
      const doc = await buildCatalogPdf({
        products, branding, withPrice,
        onProgress: (d, t) => setMsg(`Preparando fotos… ${Math.round((d / t) * 100)}%`),
      });
      doc.save(withPrice ? 'catalogo-tsx-com-precos.pdf' : 'catalogo-tsx-sem-precos.pdf');
      if (onDone) onDone();
    } catch (e) {
      console.error(e);
      window.alert('Não foi possível gerar o catálogo agora. ' + (e && e.message ? e.message : ''));
    }
    setBusy(''); setMsg('');
  };
  const label = (withPrice) => (busy === (withPrice ? 'com' : 'sem') ? msg : (withPrice ? 'Catálogo completo (com preços)' : 'Catálogo (sem preços)'));
  if (variant === 'card') {
    return (
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => run(true)}><Printer size={16} /> {label(true)}</button>
        <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => run(false)}><Printer size={16} /> {label(false)}</button>
      </div>
    );
  }
  return (
    <>
      <button className="menu-item" disabled={!!busy} onClick={() => run(true)}><FileText size={15} /> {label(true)}</button>
      <button className="menu-item" disabled={!!busy} onClick={() => run(false)}><FileText size={15} /> {label(false)}</button>
    </>
  );
}


function isCimenticio(category) {
  const norm = (category || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  return norm.includes('CIMENT');
}

function CatalogScreen({ currentVendor, stores, products, activeCategory, setActiveCategory, search, setSearch, onAddClick, cartCount, cartTotal, setScreen, logout, refreshAll, refreshing }) {
  const store = stores.find(s => s.id === currentVendor.storeId);
  const ptSort = (a, b) => (a || '').localeCompare(b || '', 'pt-BR', { sensitivity: 'base' });
  const catMap = new Map();
  products.filter(p => p.active !== false).forEach(p => {
    const norm = (p.category || '').trim();
    if (norm && !catMap.has(norm.toUpperCase())) catMap.set(norm.toUpperCase(), norm);
  });
  // Atalhos (categorias) em ordem alfabética; os produtos seguem a mesma ordem dos atalhos e, dentro de cada categoria, ordem alfabética pelo nome.
  // "Linhas de Piscinas" (menor demanda) sempre vai por último; as demais seguem em ordem alfabética.
  const isPiscina = (c) => /PISCINA/i.test((c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const sortedCats = [...catMap.values()].sort((a, b) => (isPiscina(a) - isPiscina(b)) || ptSort(a, b));
  const categories = ['Todos', ...sortedCats];
  const catRank = (c) => { const i = sortedCats.findIndex(x => x.toUpperCase() === (c || '').trim().toUpperCase()); return i === -1 ? 9999 : i; };
  const sameCategory = (a, b) => (a || '').trim().toUpperCase() === (b || '').trim().toUpperCase();
  const filtered = products.filter(p => p.active !== false)
    .filter(p => activeCategory === 'Todos' || sameCategory(p.category, activeCategory))
    .filter(p => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (catRank(a.category) - catRank(b.category)) || ptSort(a.name, b.name));
  const [menuOpen, setMenuOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [infoDocs, setInfoDocs] = useState(null); // null = carregando ou erro
  const [infoDocsError, setInfoDocsError] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState(null);
  const toggleDocs = async () => {
    const opening = !docsOpen;
    setDocsOpen(opening);
    if (opening) {
      setMenuOpen(false);
      setInfoDocsError(false);
      const list = await loadInfoDocs();
      if (list === null) setInfoDocsError(true); else setInfoDocs(list);
    }
  };
  const openDoc = async (d) => {
    if (downloadingDocId) return;
    setDownloadingDocId(d.id);
    await downloadInfoDoc(d);
    setDownloadingDocId(null);
  };

  return (
    <div className="screen">
      <header className="topbar">
        <div><div className="topbar-title">{store?.name}</div><div className="topbar-sub">{currentVendor.name}</div></div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={refreshAll} title="Atualizar catálogo" disabled={refreshing}><RefreshCw size={18} className={refreshing ? 'spin' : ''} /></button>
          <button className="icon-btn" onClick={() => setScreen('myReport')} title="Meu relatório de vendas"><BarChart3 size={18} /></button>
          <button className="icon-btn" onClick={() => setScreen('quotes')} title="Meus orçamentos"><FileText size={18} /></button>
          <button className="icon-btn" onClick={() => setScreen('myOrders')} title="Meus pedidos"><Receipt size={18} /></button>
          <div className="notif-wrap">
            <button className="icon-btn" onClick={toggleDocs} title="Informativos e fichas técnicas"><FolderOpen size={18} /></button>
            {docsOpen && (
              <div className="notif-panel menu-panel">
                {infoDocsError && <p className="hint" style={{ padding: 10 }}>Não foi possível carregar agora. Tente de novo.</p>}
                {!infoDocsError && infoDocs === null && <p className="hint" style={{ padding: 10 }}>Carregando…</p>}
                {!infoDocsError && infoDocs && infoDocs.length === 0 && <p className="hint" style={{ padding: 10 }}>Nenhum documento cadastrado ainda.</p>}
                <CatalogDownloadItems />
                {!infoDocsError && infoDocs && infoDocs.map(d => (
                  <button key={d.id} className="menu-item" disabled={downloadingDocId === d.id} onClick={() => openDoc(d)}><FileText size={15} /> {downloadingDocId === d.id ? 'Baixando…' : d.name}</button>
                ))}
              </div>
            )}
          </div>
          <div className="notif-wrap">
            <button className="icon-btn" onClick={() => { setDocsOpen(false); setMenuOpen(m => !m); }} title="Mais opções"><MoreVertical size={18} /></button>
            {menuOpen && (
              <div className="notif-panel menu-panel">
                <button className="menu-item" onClick={() => { setMenuOpen(false); setScreen('vendorConfig'); }}><Settings size={15} /> Configuração do PIN</button>
                <button className="menu-item" onClick={() => { setMenuOpen(false); logout(); }}><LogOut size={15} /> Sair</button>
              </div>
            )}
          </div>
          <button className="cart-btn" onClick={() => setScreen('cart')}>
            <ShoppingCart size={18} />
            {cartCount > 0 && <span className="badge">{cartCount}</span>}
          </button>
        </div>
      </header>
      <div className="search-row">
        <Search size={16} />
        <input placeholder="Buscar produto…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="chip-row">
        {categories.map(c => (
          <button key={c} className={activeCategory === c ? 'chip active' : 'chip'} onClick={() => setActiveCategory(c)}>{c}</button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <div className="empty-state"><Package size={28} /><p>Nenhum produto encontrado.</p></div>
      ) : (
        <div className="product-grid">
          {filtered.map(p => (
            <div key={p.id} className="product-card">
              <div className="product-photo">
                {p.photo ? <img src={p.photo} alt={p.name} loading="lazy" decoding="async" /> : <div className="photo-placeholder"><Package size={22} /></div>}
              </div>
              <div className="product-info">
                <div className="product-name">{p.name}</div>
                <div className="product-category">{p.category}</div>
                {productSpecsLine(p) && <div className="product-specs">{productSpecsLine(p)}</div>}
                <div className="product-price">{currency(p.price)} <span style={{ fontSize: 11, fontWeight: 400 }}>/ {unitShort(productUnit(p))}</span></div>
                <button className="add-btn" onClick={() => onAddClick(p.id)}><ShoppingCart size={18} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {cartCount > 0 && (
        <div className="floating-cart" onClick={() => setScreen('cart')}>
          <span>{cartCount} item{cartCount > 1 ? 's' : ''} diferente{cartCount > 1 ? 's' : ''} no carrinho</span>
          <strong>{currency(cartTotal)}</strong>
        </div>
      )}
    </div>
  );
}

function CartScreen({ cartDetailed, setQty, setItemDiscount, removeFromCart, cartSubtotal, setScreen, editingOrderId, cancelEdit }) {
  return (
    <div className="screen">
      <header className="topbar">
        <div className="topbar-left">
          <button className="icon-btn" onClick={() => setScreen('catalog')} title="Início"><Home size={18} /></button>
        </div>
        <div className="topbar-title">Carrinho</div>
        <div style={{ width: 34 }} />
      </header>
      {editingOrderId && (
        <div className="edit-banner">Editando orçamento existente · <button onClick={() => { cancelEdit(); setScreen('catalog'); }}>Cancelar edição</button></div>
      )}
      {cartDetailed.length === 0 ? (
        <div className="empty-state">
          <ShoppingCart size={28} /><p>Seu carrinho está vazio.</p>
          <button className="btn-secondary" onClick={() => setScreen('catalog')}>Voltar ao catálogo</button>
        </div>
      ) : (
        <>
          <div className="cart-list">
            {cartDetailed.map(i => (
              <div key={i.productId} className="cart-item">
                <div className="cart-item-photo">{i.product.photo ? <img src={i.product.photo} alt="" /> : <Package size={18} />}</div>
                <div className="cart-item-info">
                  <div className="cart-item-name">{i.product.name}</div>
                  <div className="cart-item-price">{currency(i.product.price)} / {unitShort(productUnit(i.product))} {i.discPercent > 0 && <span className="disc-tag">-{i.discPercent}%</span>}</div>
                  <div className="disc-row">
                    <span>Desc. %</span>
                    <input type="number" min="0" max="100" className="disc-input" value={i.discountPercent} onChange={e => setItemDiscount(i.productId, e.target.value)} />
                  </div>
                </div>
                <div className="qty-control">
                  <button onClick={() => setQty(i.productId, i.qty - 1)}><Minus size={14} /></button>
                  <span onClick={() => setQty(i.productId, i.qty)}>{fmtQty(i.qty)}</span>
                  <button onClick={() => setQty(i.productId, i.qty + 1)}><Plus size={14} /></button>
                </div>
                <button className="icon-btn" onClick={() => removeFromCart(i.productId)}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
          <div className="cart-summary">
            <div className="cart-total-row"><span>Subtotal</span><strong>{currency(cartSubtotal)}</strong></div>
            <button className="btn-primary" onClick={() => setScreen('checkout')}>{editingOrderId ? 'Continuar edição' : 'Finalizar orçamento'}</button>
          </div>
        </>
      )}
    </div>
  );
}

function CheckoutScreen({ checkout, setCheckout, cartSubtotal, descontoRevendaPercent, afterResale, generalDiscountPercent, cartTotal, salvarOrcamento, setScreen, editingOrderId, cancelEdit }) {
  const nomeRef = useRef(null);
  const telefoneRef = useRef(null);
  const enderecoRef = useRef(null);
  const descontoRef = useRef(null);
  const obsRef = useRef(null);
  const goNext = (nextRef) => (e) => { if (e.key === 'Enter') { e.preventDefault(); nextRef.current && nextRef.current.focus(); } };
  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen('catalog')} title="Início"><Home size={18} /></button>
        <div className="topbar-title">Dados do cliente</div>
        <button className="icon-btn" onClick={() => setScreen('cart')}><ArrowLeft size={18} /></button>
      </header>
      {editingOrderId && (
        <div className="edit-banner">Editando orçamento existente · <button onClick={() => { cancelEdit(); setScreen('catalog'); }}>Cancelar edição</button></div>
      )}
      <div className="form-stack pad">
        <label>Nome do cliente *
          <input ref={nomeRef} className="input-lg" value={checkout.nome} onChange={e => setCheckout({ ...checkout, nome: e.target.value })} onKeyDown={goNext(telefoneRef)} enterKeyHint="next" placeholder="Nome completo" />
        </label>
        <label>Telefone / WhatsApp
          <input ref={telefoneRef} className="input-lg" type="tel" inputMode="tel" value={checkout.telefone} onChange={e => setCheckout({ ...checkout, telefone: e.target.value })} onKeyDown={goNext(enderecoRef)} enterKeyHint="next" placeholder="(00) 00000-0000" />
        </label>
        <label>Endereço de entrega
          <input ref={enderecoRef} className="input-lg" value={checkout.endereco} onChange={e => setCheckout({ ...checkout, endereco: e.target.value })} onKeyDown={goNext(descontoRef)} enterKeyHint="next" placeholder="Opcional" />
        </label>
        <p className="hint">Telefone e endereço podem ficar em branco por enquanto, mas serão obrigatórios para converter este orçamento em pedido.</p>
        <label>Desconto geral (%)
          <input ref={descontoRef} className="input-lg" type="number" inputMode="numeric" min="0" max="100" value={checkout.descontoGeral} onChange={e => setCheckout({ ...checkout, descontoGeral: e.target.value })} onKeyDown={goNext(obsRef)} enterKeyHint="next" placeholder="0" />
        </label>
        <label>Observações
          <textarea ref={obsRef} rows={3} className="input-lg" value={checkout.obs} onChange={e => setCheckout({ ...checkout, obs: e.target.value })} placeholder="Opcional" />
        </label>
        <div className="cart-total-row"><span>Subtotal</span><span>{currency(cartSubtotal)}</span></div>
        {descontoRevendaPercent > 0 && <div className="cart-total-row muted-row"><span>Desconto de revenda ({descontoRevendaPercent}%) — automático</span><span>- {currency(cartSubtotal - afterResale)}</span></div>}
        {generalDiscountPercent > 0 && <div className="cart-total-row muted-row"><span>Desconto geral ({generalDiscountPercent}%)</span><span>- {currency(afterResale - cartTotal)}</span></div>}
        <div className="cart-total-row"><span>Total do orçamento</span><strong>{currency(cartTotal)}</strong></div>
        <button className="btn-primary" disabled={!checkout.nome.trim()} onClick={salvarOrcamento}>{editingOrderId ? 'Salvar alterações' : 'Salvar orçamento'}</button>
      </div>
    </div>
  );
}

function OrderSummaryScreen({ order, waLink, setScreen, generatePDF, pdfLibReady, convertToPedido, backScreen = 'catalog', onEdit, branding, stores, representantes, gerentes }) {
  const isPedido = order.status === 'pedido';
  const isVendorFlow = backScreen === 'catalog' || backScreen === 'quotes' || backScreen === 'myReport';
  const store = stores?.find(s => s.id === order.storeId);
  const rep = store?.representanteId ? representantes?.find(r => r.id === store.representanteId) : null;
  const ger = gerentes?.find(g => g.storeId === order.storeId && g.status !== 'pendente');
  const emailOptions = [
    rep?.email ? { label: `Representante (${rep.name})`, email: rep.email } : null,
    ger?.email ? { label: `Gerente (${ger.name})`, email: ger.email } : null,
    branding?.companyEmail ? { label: 'Empresa', email: branding.companyEmail } : null,
  ].filter(Boolean);
  const mailtoLink = (email) => {
    const subject = `${isPedido ? 'Pedido' : 'Orçamento'} nº ${order.numero || '—'} — ${order.storeName}`;
    const body = [
      `Loja: ${order.storeName}`, `Vendedor: ${order.vendorName}`, `Cliente: ${order.cliente.nome}`,
      `Total: ${currency(order.total)}`, '', 'O PDF completo está anexado (baixe pelo botão "Baixar PDF" e anexe aqui).',
    ].join('\n');
    return `mailto:${email || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };
  return (
    <div className="screen">
      <header className="topbar no-print">
        <button className="icon-btn" onClick={() => setScreen(backScreen)} title="Voltar"><Home size={18} /></button>
        <div className="topbar-title">{isPedido ? 'Pedido confirmado' : 'Orçamento salvo'}</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="printable">
        <div className={isPedido ? 'status-badge status-pedido' : 'status-badge status-orcamento'}>{isPedido ? 'Pedido' : 'Orçamento'}</div>
        <h2>{isPedido ? 'Pedido' : 'Orçamento'}</h2>
        <p className="muted">Nº {order.numero || '—'} · {order.storeName} · Vendedor: {order.vendorName} · {new Date(order.createdAt).toLocaleString('pt-BR')}</p>
        <div className="divider" />
        <p><strong>Cliente:</strong> {order.cliente.nome}</p>
        {order.cliente.telefone && <p><strong>Telefone:</strong> {order.cliente.telefone}</p>}
        {order.cliente.endereco && <p><strong>Endereço:</strong> {order.cliente.endereco}</p>}
        <div className="divider" />
        <table className="order-table">
          <thead><tr><th>Produto</th><th>Qtd</th><th>Preço</th><th>Desc.</th><th>Subtotal</th></tr></thead>
          <tbody>
            {order.items.map(i => {
              const lineTotal = i.price * i.qty * (1 - (i.discountPercent || 0) / 100);
              const pkg = packagingLine(i);
              return (
                <React.Fragment key={i.productId}>
                  <tr><td>{i.name}</td><td>{itemQtyText(i)}</td><td>{itemPriceText(i)}</td><td>{i.discountPercent || 0}%</td><td>{currency(lineTotal)}</td></tr>
                  {pkg && <tr className="spec-row"><td colSpan={5}>{pkg}</td></tr>}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {order.descontoRevendaPercent > 0 && <p className="muted">Desconto de revenda: {order.descontoRevendaPercent}%</p>}
        {order.generalDiscountPercent > 0 && <p className="muted">Desconto geral: {order.generalDiscountPercent}%</p>}
        {orderTotalWeight(order) > 0 && <p className="muted"><Weight size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />Peso total: {orderTotalWeight(order).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg</p>}
        <div className="order-total">Total: {currency(order.total)}</div>
        {order.cliente.obs && <p><strong>Obs:</strong> {order.cliente.obs}</p>}
      </div>
      <div className="form-stack pad no-print">
        {!isPedido && isVendorFlow && onEdit && (
          <button className="btn-secondary" onClick={() => onEdit(order)}>✎ Editar orçamento</button>
        )}
        {!isPedido && (
          <button className="btn-secondary" onClick={() => { const missing = getMissingFields(order); if (missing.length) { window.alert(`Preencha antes de gerar o pedido: ${missing.join(', ')}.`); return; } convertToPedido(order.id); }}><CheckCircle2 size={16} /> Converter em pedido agora</button>
        )}
        <button className="btn-secondary" disabled={!pdfLibReady} onClick={() => generatePDF(order)}>
          <Printer size={16} /> {pdfLibReady ? 'Baixar PDF' : 'Preparando gerador de PDF…'}
        </button>
        <a className="btn-whatsapp" href={waLink(order)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Enviar por WhatsApp</a>
        {emailOptions.map(opt => (
          <a key={opt.email} className="btn-secondary" href={mailtoLink(opt.email)}><Mail size={16} /> Enviar por e-mail — {opt.label}</a>
        ))}
        <button className="btn-primary" onClick={() => setScreen(backScreen)}>{backScreen === 'catalog' ? 'Novo orçamento' : 'Voltar'}</button>
      </div>
    </div>
  );
}

function QuotesScreen({ orders, convertToPedido, setScreen, onOpenOrder }) {
  const sorted = [...orders].filter(o => o.status === 'orcamento').sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen('catalog')} title="Início"><Home size={18} /></button>
        <div className="topbar-title">Meus orçamentos</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="admin-list pad">
        {sorted.map(o => (
          <div key={o.id} className="order-row clickable" onClick={() => onOpenOrder(o)}>
            <div>
              <div><strong>{o.cliente.nome}</strong> <span className="muted">nº {o.numero || '—'}</span></div>
              <div className="muted">{new Date(o.createdAt).toLocaleString('pt-BR')} · {currency(o.total)}</div>
              <span className="status-badge status-orcamento">Orçamento</span>
            </div>
            <button className="btn-secondary small" onClick={(e) => { e.stopPropagation(); const missing = getMissingFields(o); if (missing.length) { window.alert(`Preencha antes de gerar o pedido: ${missing.join(', ')}.`); return; } convertToPedido(o.id); }}><CheckCircle2 size={14} /> Converter</button>
          </div>
        ))}
        {sorted.length === 0 && <p className="hint">Você não tem orçamentos pendentes agora.</p>}
      </div>
    </div>
  );
}

function MyOrdersScreen({ orders, setScreen, onOpenOrder }) {
  const sorted = [...orders].filter(o => o.status === 'pedido').sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen('catalog')} title="Início"><Home size={18} /></button>
        <div className="topbar-title">Meus pedidos</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="admin-list pad">
        {sorted.map(o => (
          <div key={o.id} className="order-row clickable" onClick={() => onOpenOrder(o)}>
            <div>
              <div><strong>{o.cliente.nome}</strong> <span className="muted">nº {o.numero || '—'}</span></div>
              <div className="muted">{new Date(o.createdAt).toLocaleString('pt-BR')} · {currency(o.total)}</div>
              <span className="status-badge status-pedido">Pedido</span>
            </div>
            <span className="muted">Comissão: {currency(o.commissionVendorValue)}</span>
          </div>
        ))}
        {sorted.length === 0 && <p className="hint">Você ainda não tem pedidos confirmados.</p>}
      </div>
    </div>
  );
}

function PeriodFilter({ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }) {
  return (
    <div className="period-filter">
      <div className="chip-row" style={{ padding: 0 }}>
        {[['dia', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês atual'], ['periodo', 'Período'], ['todos', 'Tudo']].map(([key, label]) => (
          <button key={key} className={period === key ? 'chip active' : 'chip'} onClick={() => setPeriod(key)}>{label}</button>
        ))}
      </div>
      {period === 'periodo' && (
        <div className="admin-form-actions" style={{ gap: 12, marginTop: 10 }}>
          <label style={{ flex: 1 }}>De
            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} />
          </label>
          <label style={{ flex: 1 }}>Até
            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} />
          </label>
        </div>
      )}
    </div>
  );
}

function MyReportScreen({ orders, setScreen, pdfLibReady, onOpenOrder, branding }) {
  const [period, setPeriod] = useState('mes');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const pedidos = orders.filter(o => o.status === 'pedido' && isWithinPeriod(o.createdAt, period, customFrom, customTo))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const totalPedidos = pedidos.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const totalComissao = pedidos.reduce((s, o) => s + (Number(o.commissionVendorValue) || 0), 0);
  const totalComissaoPaga = pedidos.filter(o => o.vendorCommissionPaid).reduce((s, o) => s + (Number(o.commissionVendorValue) || 0), 0);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = pdfHeader(doc, branding, 'Meu relatório de vendas', [`Período: ${periodLabel(period, customFrom, customTo)}`]);
    const cols = [
      { label: 'Data', width: 30 },
      { label: 'Cliente', width: 70, maxChars: 36 },
      { label: 'Total', width: 40, align: 'right' },
      { label: 'Comissão', width: 40, align: 'right' },
    ];
    const rows = pedidos.map(o => [
      new Date(o.createdAt).toLocaleDateString('pt-BR'), o.cliente.nome, currency(o.total), currency(o.commissionVendorValue),
    ]);
    const totalsRow = ['', `${pedidos.length} pedido(s)`, currency(totalPedidos), currency(totalComissao)];
    y = drawPdfTable(doc, 14, y, cols, rows, totalsRow);
    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen('catalog')} title="Início"><Home size={18} /></button>
        <div className="topbar-title">Meu relatório de vendas</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="form-stack pad">
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />

        <div className="stats-row">
          <div className="stat-card"><div className="stat-label">Pedidos</div><div className="stat-value">{pedidos.length} · {currency(totalPedidos)}</div></div>
          <div className="stat-card"><div className="stat-label">Minha comissão</div><div className="stat-value green">{currency(totalComissao)}</div></div>
          <div className="stat-card"><div className="stat-label">Já recebida</div><div className="stat-value">{currency(totalComissaoPaga)}</div></div>
          <div className="stat-card"><div className="stat-label">Saldo a receber</div><div className="stat-value green">{currency(totalComissao - totalComissaoPaga)}</div></div>
        </div>

        <div className="admin-list">
          {pedidos.map(o => (
            <div key={o.id} className="order-row clickable" onClick={() => onOpenOrder(o)}>
              <div>
                <div><strong>{o.cliente.nome}</strong> <span className="muted">nº {o.numero || '—'}</span></div>
                <div className="muted">{new Date(o.createdAt).toLocaleString('pt-BR')}</div>
              </div>
              <div className="order-row-values">
                <span>{currency(o.total)}</span>
                <span className="muted">Comissão: {currency(o.commissionVendorValue)} {o.vendorCommissionPaid ? <span className="paid-toggle paid" style={{ pointerEvents: 'none' }}>Recebida</span> : <span className="paid-toggle a-receber" style={{ pointerEvents: 'none' }}>A receber</span>}</span>
              </div>
            </div>
          ))}
          {pedidos.length === 0 && <p className="hint">Nenhum pedido nesse período.</p>}
        </div>
        {pedidos.length > 0 && (
          <div className="stat-card total-footer">
            <strong>Total do período:</strong> {currency(totalPedidos)} em vendas · {currency(totalComissao)} de comissão
          </div>
        )}
        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename="meu-relatorio-vendas.pdf" />
      </div>
    </div>
  );
}

function InfoDocsButton() {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState(null);
  const [err, setErr] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const toggle = async () => {
    const opening = !open;
    setOpen(opening);
    if (opening) {
      setErr(false);
      const list = await loadInfoDocs();
      if (list === null) setErr(true); else setDocs(list);
    }
  };
  const openDoc = async (d) => {
    if (downloadingId) return;
    setDownloadingId(d.id);
    await downloadInfoDoc(d);
    setDownloadingId(null);
  };
  return (
    <div className="notif-wrap">
      <button className="icon-btn" onClick={toggle} title="Informativos e fichas técnicas"><FolderOpen size={18} /></button>
      {open && (
        <div className="notif-panel menu-panel">
          {err && <p className="hint" style={{ padding: 10 }}>Não foi possível carregar agora. Tente de novo.</p>}
          {!err && docs === null && <p className="hint" style={{ padding: 10 }}>Carregando…</p>}
          {!err && docs && docs.length === 0 && <p className="hint" style={{ padding: 10 }}>Nenhum documento cadastrado ainda.</p>}
          <CatalogDownloadItems />
          {!err && docs && docs.map(d => (
            <button key={d.id} className="menu-item" disabled={downloadingId === d.id} onClick={() => openDoc(d)}><FileText size={15} /> {downloadingId === d.id ? 'Baixando…' : d.name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationBell({ notifications, storeIds, role, orders, onOpenOrder, markRead }) {
  const [open, setOpen] = useState(false);
  const field = role === 'rep' ? 'readRep' : role === 'ger' ? 'readGer' : 'readAdmin';
  const mine = notifications.filter(n => storeIds.includes(n.storeId)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const unread = mine.filter(n => !n[field]).length;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) markRead(storeIds, role);
  };
  return (
    <div className="notif-wrap">
      <button className="icon-btn" onClick={toggle} title="Notificações">
        <Bell size={18} />
        {unread > 0 && <span className="notif-badge">{unread}</span>}
      </button>
      {open && (
        <div className="notif-panel">
          <div className="notif-panel-title">Pedidos confirmados</div>
          {mine.length === 0 && <p className="hint">Nenhuma notificação ainda.</p>}
          {mine.slice(0, 25).map(n => (
            <div key={n.id} className="notif-item" onClick={() => { const o = orders.find(x => x.id === n.orderId); if (o) { onOpenOrder(o); setOpen(false); } }}>
              <div><strong>{n.clienteNome}</strong> — {n.storeName}</div>
              <div className="muted">Vendedor: {n.vendorName} · {currency(n.total)} · nº {n.orderNumero || '—'}</div>
              <div className="muted">{new Date(n.createdAt).toLocaleString('pt-BR')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RepresentanteScreen({ currentRepresentante, stores, vendors, orders, logout, refreshAll, refreshing, pdfLibReady, onOpenOrder, branding, setScreen, metas, notifications, markNotificationsRead, onSelectStore }) {
  const [period, setPeriod] = useState('mes');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [expandedStoreId, setExpandedStoreId] = useState(null);

  const myStores = stores.filter(s => s.representanteId === currentRepresentante.id);
  const myStoreIds = myStores.map(s => s.id);
  const filtered = orders.filter(o => o.status === 'pedido' && myStoreIds.includes(o.storeId) && isWithinPeriod(o.createdAt, period, customFrom, customTo));
  const totalFaturamento = filtered.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const totalComissaoGeral = filtered.reduce((s, o) => s + (Number(o.commissionRepresentanteValue) || 0), 0);

  const mesAtual = currentMonthStr();

  const porLoja = myStores.map(s => {
    const pedidos = filtered.filter(o => o.storeId === s.id);
    const pedValue = pedidos.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const comissao = pedidos.reduce((sum, o) => sum + (Number(o.commissionRepresentanteValue) || 0), 0);
    const faturamentoMes = orders.filter(o => o.status === 'pedido' && o.storeId === s.id && o.createdAt.slice(0, 7) === mesAtual).reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const meta = getMeta(metas, s.id, null, mesAtual);
    return { id: s.id, name: s.name, pedCount: pedidos.length, pedValue, comissao, faturamentoMes, meta };
  });
  const totalPedCount = porLoja.reduce((s, l) => s + l.pedCount, 0);
  const totalPedValue = porLoja.reduce((s, l) => s + l.pedValue, 0);

  const goToStore = (storeId) => onSelectStore(storeId, period, customFrom, customTo);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = pdfHeader(doc, branding, 'Relatório do representante', [
      `Representante: ${currentRepresentante.name} · Todas as lojas`,
      `Período: ${periodLabel(period, customFrom, customTo)}`,
    ]);
    const cols = [
      { label: 'Data', width: 20 },
      { label: 'Loja', width: 38, maxChars: 24 },
      { label: 'Cliente', width: 38, maxChars: 24 },
      { label: 'Total', width: 28, align: 'right' },
      { label: 'C. loja', width: 28, align: 'right' },
      { label: 'C. repr.', width: 30, align: 'right' },
    ];
    const rows = filtered.map(o => [
      new Date(o.createdAt).toLocaleDateString('pt-BR'), o.storeName, o.cliente.nome,
      currency(o.total), currency(o.commissionStoreValue), currency(o.commissionRepresentanteValue),
    ]);
    const totalsRow = ['', '', `${filtered.length} pedido(s)`, currency(totalFaturamento), '', currency(totalComissaoGeral)];
    y = drawPdfTable(doc, 14, y, cols, rows, totalsRow, 7.5);
    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div className="screen">
      <header className="topbar">
        <div><div className="topbar-title">Painel do representante</div><div className="topbar-sub">{currentRepresentante.name}</div></div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={refreshAll} title="Atualizar dados" disabled={refreshing}><RefreshCw size={18} className={refreshing ? 'spin' : ''} /></button>
          <NotificationBell notifications={notifications} storeIds={myStoreIds} role="rep" orders={orders} onOpenOrder={onOpenOrder} markRead={markNotificationsRead} />
          <InfoDocsButton />
          <button className="icon-btn" onClick={() => setScreen('repConfig')} title="Configurações"><Settings size={18} /></button>
          <button className="icon-btn" onClick={logout} title="Sair"><LogOut size={18} /></button>
        </div>
      </header>
      <div className="form-stack pad">
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />

        <div className="stats-row">
          <div className="stat-card"><div className="stat-label">Lojas atendidas</div><div className="stat-value">{myStores.length}</div></div>
          <div className="stat-card"><div className="stat-label">Pedidos convertidos</div><div className="stat-value">{filtered.length}</div></div>
          <div className="stat-card"><div className="stat-label">Faturamento</div><div className="stat-value">{currency(totalFaturamento)}</div></div>
          <div className="stat-card"><div className="stat-label">Minha comissão total</div><div className="stat-value green">{currency(totalComissaoGeral)}</div></div>
        </div>

        <h3 className="report-heading">Por loja</h3>
        <div className="report-cards">
          {porLoja.map(l => (
            <div key={l.id} className="report-card">
              <div className="report-card-title">{l.name}</div>
              <div className="report-card-row"><span className="label">Pedidos</span><span>{l.pedCount} · {currency(l.pedValue)}</span></div>
              <div className="report-card-row"><span className="label">Minha comissão</span><span className="green">{currency(l.comissao)}</span></div>
              {l.meta && <GoalProgress label="Este mês" current={l.faturamentoMes} goal={l.meta} />}
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button className="btn-secondary small" onClick={() => setExpandedStoreId(expandedStoreId === l.id ? null : l.id)}><TrendingUp size={13} /> Ranking</button>
                <button className="btn-secondary small" onClick={() => goToStore(l.id)}>Ver pedidos</button>
              </div>
            </div>
          ))}
          {porLoja.length > 0 && (
            <div className="report-card footer">
              <div className="report-card-row"><span className="label">Total pedidos</span><span>{totalPedCount} · {currency(totalPedValue)}</span></div>
              <div className="report-card-row"><span className="label">Comissão total</span><span className="green">{currency(totalComissaoGeral)}</span></div>
            </div>
          )}
          {porLoja.length === 0 && <p className="hint">Nenhuma loja vinculada a você ainda.</p>}
        </div>

        {expandedStoreId && (
          <div className="ranking-box">
            <div className="report-heading" style={{ marginTop: 0 }}>Ranking de vendedores — {myStores.find(s => s.id === expandedStoreId)?.name}</div>
            {vendorRanking(expandedStoreId, filtered, vendors).map((v, idx) => (
              <div key={v.id} className="ranking-row"><span>{idx + 1}. {v.name}</span><span>{v.count} pedido(s) · {currency(v.total)}</span></div>
            ))}
            {vendorRanking(expandedStoreId, filtered, vendors).length === 0 && <p className="hint">Nenhum vendedor com pedidos nesse período.</p>}
          </div>
        )}

        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename="relatorio-representante.pdf" />
      </div>
    </div>
  );
}

function RepStoreDetailScreen({ currentRepresentante, storeId, initialPeriod, initialCustomFrom, initialCustomTo, stores, orders, setScreen, pdfLibReady, branding, onOpenOrder }) {
  const [period, setPeriod] = useState(initialPeriod || 'mes');
  const [customFrom, setCustomFrom] = useState(initialCustomFrom || '');
  const [customTo, setCustomTo] = useState(initialCustomTo || '');

  const store = stores.find(s => s.id === storeId);
  const pedidos = orders.filter(o => o.status === 'pedido' && o.storeId === storeId && isWithinPeriod(o.createdAt, period, customFrom, customTo))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const faturamentoTotal = pedidos.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const comissaoTotal = pedidos.reduce((s, o) => s + (Number(o.commissionRepresentanteValue) || 0), 0);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = pdfHeader(doc, branding, `Relatório — ${store?.name || ''}`, [
      `Representante: ${currentRepresentante.name}`,
      `Período: ${periodLabel(period, customFrom, customTo)}`,
    ]);
    const cols = [
      { label: 'Data', width: 30 },
      { label: 'Cliente', width: 70, maxChars: 36 },
      { label: 'Total', width: 40, align: 'right' },
      { label: 'Minha comissão', width: 40, align: 'right' },
    ];
    const rows = pedidos.map(o => [new Date(o.createdAt).toLocaleDateString('pt-BR'), o.cliente.nome, currency(o.total), currency(o.commissionRepresentanteValue)]);
    const totalsRow = ['', `${pedidos.length} pedido(s)`, currency(faturamentoTotal), currency(comissaoTotal)];
    y = drawPdfTable(doc, 14, y, cols, rows, totalsRow);
    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen('repDashboard')} title="Voltar"><ArrowLeft size={18} /></button>
        <div className="topbar-title">{store?.name || 'Loja'}</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="form-stack pad">
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />
        <div className="stats-row">
          <div className="stat-card"><div className="stat-label">Pedidos</div><div className="stat-value">{pedidos.length}</div></div>
          <div className="stat-card"><div className="stat-label">Faturamento</div><div className="stat-value">{currency(faturamentoTotal)}</div></div>
          <div className="stat-card"><div className="stat-label">Minha comissão</div><div className="stat-value green">{currency(comissaoTotal)}</div></div>
        </div>
        <h3 className="report-heading">Pedidos de {store?.name}</h3>
        <div className="admin-list">
          {pedidos.map(o => (
            <div key={o.id} className="order-row clickable" onClick={() => onOpenOrder(o)}>
              <div>
                <div><strong>{o.cliente.nome}</strong> — {o.vendorName} <span className="muted">nº {o.numero || '—'}</span></div>
                <div className="muted">{new Date(o.createdAt).toLocaleString('pt-BR')}</div>
              </div>
              <div className="order-row-values">
                <span>{currency(o.total)}</span>
                <span className="muted green">Minha: {currency(o.commissionRepresentanteValue)}</span>
              </div>
            </div>
          ))}
          {pedidos.length === 0 && <p className="hint">Nenhum pedido dessa loja nesse período.</p>}
        </div>
        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename={`relatorio-${(store?.name || 'loja').replace(/\s+/g, '-').toLowerCase()}.pdf`} />
      </div>
    </div>
  );
}

function GerenteScreen({ currentGerente, stores, vendors, orders, logout, refreshAll, refreshing, pdfLibReady, onOpenOrder, branding, setScreen, onSelectVendor, metas, notifications, markNotificationsRead }) {
  const [period, setPeriod] = useState('mes');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState('');

  const myStore = stores.find(s => s.id === currentGerente.storeId);
  const pedidos = orders.filter(o => o.status === 'pedido' && o.storeId === currentGerente.storeId && isWithinPeriod(o.createdAt, period, customFrom, customTo));
  const faturamentoTotal = pedidos.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const comissaoLojaTotal = pedidos.reduce((s, o) => s + (Number(o.commissionStoreValue) || 0), 0);

  const mesAtual = currentMonthStr();
  const faturamentoMesAtual = orders.filter(o => o.status === 'pedido' && o.storeId === currentGerente.storeId && o.createdAt.slice(0, 7) === mesAtual).reduce((s, o) => s + (Number(o.total) || 0), 0);
  const metaLoja = getMeta(metas, currentGerente.storeId, null, mesAtual);

  const storeVendors = vendors.filter(v => v.storeId === currentGerente.storeId && v.status !== 'pendente');
  const porVendedor = storeVendors.map(v => {
    const ped = pedidos.filter(o => o.vendorId === v.id);
    const pedValue = ped.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const comissaoLoja = ped.reduce((s, o) => s + (Number(o.commissionStoreValue) || 0), 0);
    return { id: v.id, name: v.name, pedCount: ped.length, pedValue, comissaoLoja };
  }).sort((a, b) => b.pedValue - a.pedValue);
  const totPedCount = porVendedor.reduce((s, v) => s + v.pedCount, 0);
  const totPedValue = porVendedor.reduce((s, v) => s + v.pedValue, 0);

  const goToVendor = (vendorId) => onSelectVendor(vendorId, period, customFrom, customTo);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = pdfHeader(doc, branding, 'Relatório da loja', [
      `Loja: ${myStore?.name || ''} · Gerente: ${currentGerente.name}`,
      `Período: ${periodLabel(period, customFrom, customTo)}`,
    ]);
    doc.setFont(undefined, 'bold');
    doc.setFontSize(11);
    doc.text('Por vendedor', 14, y); y += 9;
    doc.setFont(undefined, 'normal');
    const cols = [
      { label: 'Vendedor', width: 46, maxChars: 28 },
      { label: 'Pedidos', width: 26, align: 'right' },
      { label: 'Faturamento', width: 40, align: 'right' },
      { label: 'Comissão loja', width: 40, align: 'right' },
    ];
    const rows = porVendedor.map(v => [v.name, v.pedCount, currency(v.pedValue), currency(v.comissaoLoja)]);
    const totalsRow = ['Total', totPedCount, currency(totPedValue), currency(comissaoLojaTotal)];
    y = drawPdfTable(doc, 14, y, cols, rows, totalsRow);
    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div className="screen">
      <header className="topbar">
        <div><div className="topbar-title">{myStore?.name}</div><div className="topbar-sub">Gerente: {currentGerente.name}</div></div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={refreshAll} title="Atualizar dados" disabled={refreshing}><RefreshCw size={18} className={refreshing ? 'spin' : ''} /></button>
          <NotificationBell notifications={notifications} storeIds={[currentGerente.storeId]} role="ger" orders={orders} onOpenOrder={onOpenOrder} markRead={markNotificationsRead} />
          <InfoDocsButton />
          <button className="icon-btn" onClick={() => setScreen('gerConfig')} title="Configurações"><Settings size={18} /></button>
          <button className="icon-btn" onClick={logout} title="Sair"><LogOut size={18} /></button>
        </div>
      </header>
      <div className="form-stack pad">
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />
        <label>Vendedor
          <select value={selectedVendorId} onChange={e => { setSelectedVendorId(e.target.value); if (e.target.value) goToVendor(e.target.value); }}>
            <option value="">Geral (todos os vendedores)</option>
            {storeVendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>

        <div className="stats-row">
          <div className="stat-card"><div className="stat-label">Faturamento da loja (Geral)</div><div className="stat-value">{currency(faturamentoTotal)}</div></div>
          <div className="stat-card"><div className="stat-label">Comissão da loja</div><div className="stat-value">{currency(comissaoLojaTotal)}</div></div>
        </div>

        {metaLoja && <GoalProgress label="Faturamento deste mês" current={faturamentoMesAtual} goal={metaLoja} />}

        <h3 className="report-heading">Ranking por vendedor</h3>
        <div className="report-cards">
          {porVendedor.map(v => {
            const metaVendedor = getMeta(metas, currentGerente.storeId, v.id, mesAtual);
            const faturamentoVendedorMes = orders.filter(o => o.status === 'pedido' && o.vendorId === v.id && o.storeId === currentGerente.storeId && o.createdAt.slice(0, 7) === mesAtual).reduce((s, o) => s + (Number(o.total) || 0), 0);
            return (
              <div key={v.id} className="report-card">
                <div className="report-card-title">{v.name}</div>
                <div className="report-card-row"><span className="label">Pedidos</span><span>{v.pedCount} · {currency(v.pedValue)}</span></div>
                <div className="report-card-row"><span className="label">Comissão loja</span><span>{currency(v.comissaoLoja)}</span></div>
                {metaVendedor && <GoalProgress label="Este mês" current={faturamentoVendedorMes} goal={metaVendedor} />}
                <button className="btn-secondary small" style={{ marginTop: 8 }} onClick={() => goToVendor(v.id)}>Ver pedidos</button>
              </div>
            );
          })}
          {porVendedor.length > 0 && (
            <div className="report-card footer">
              <div className="report-card-row"><span className="label">Total pedidos</span><span>{totPedCount} · {currency(totPedValue)}</span></div>
              <div className="report-card-row"><span className="label">Comissão total</span><span>{currency(comissaoLojaTotal)}</span></div>
            </div>
          )}
          {porVendedor.length === 0 && <p className="hint">Nenhum vendedor cadastrado para esta loja ainda.</p>}
        </div>

        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename="relatorio-loja.pdf" />
      </div>
    </div>
  );
}

function GerenteVendorDetailScreen({ currentGerente, vendorId, initialPeriod, initialCustomFrom, initialCustomTo, stores, vendors, orders, setScreen, pdfLibReady, branding, onOpenOrder }) {
  const [period, setPeriod] = useState(initialPeriod || 'mes');
  const [customFrom, setCustomFrom] = useState(initialCustomFrom || '');
  const [customTo, setCustomTo] = useState(initialCustomTo || '');

  const myStore = stores.find(s => s.id === currentGerente.storeId);
  const vendor = vendors.find(v => v.id === vendorId);
  const pedidos = orders.filter(o => o.status === 'pedido' && o.vendorId === vendorId && o.storeId === currentGerente.storeId && isWithinPeriod(o.createdAt, period, customFrom, customTo))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const faturamentoTotal = pedidos.reduce((s, o) => s + (Number(o.total) || 0), 0);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = pdfHeader(doc, branding, `Relatório de vendas — ${vendor?.name || ''}`, [
      `Loja: ${myStore?.name || ''} · Gerente: ${currentGerente.name}`,
      `Período: ${periodLabel(period, customFrom, customTo)}`,
    ]);
    const cols = [
      { label: 'Data', width: 30 },
      { label: 'Cliente', width: 70, maxChars: 36 },
      { label: 'Total', width: 40, align: 'right' },
    ];
    const rows = pedidos.map(o => [new Date(o.createdAt).toLocaleDateString('pt-BR'), o.cliente.nome, currency(o.total)]);
    const totalsRow = ['', `${pedidos.length} pedido(s)`, currency(faturamentoTotal)];
    y = drawPdfTable(doc, 14, y, cols, rows, totalsRow);
    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setScreen('gerenteDashboard')} title="Voltar"><ArrowLeft size={18} /></button>
        <div className="topbar-title">{vendor?.name || 'Vendedor'}</div>
        <div style={{ width: 34 }} />
      </header>
      <div className="form-stack pad">
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />
        <div className="stats-row">
          <div className="stat-card"><div className="stat-label">Pedidos</div><div className="stat-value">{pedidos.length}</div></div>
          <div className="stat-card"><div className="stat-label">Faturamento</div><div className="stat-value">{currency(faturamentoTotal)}</div></div>
        </div>
        <h3 className="report-heading">Pedidos de {vendor?.name}</h3>
        <div className="admin-list">
          {pedidos.map(o => (
            <div key={o.id} className="order-row clickable" onClick={() => onOpenOrder(o)}>
              <div>
                <div><strong>{o.cliente.nome}</strong> <span className="muted">nº {o.numero || '—'}</span></div>
                <div className="muted">{new Date(o.createdAt).toLocaleString('pt-BR')}</div>
              </div>
              <div className="order-row-values"><span>{currency(o.total)}</span></div>
            </div>
          ))}
          {pedidos.length === 0 && <p className="hint">Nenhum pedido desse vendedor nesse período.</p>}
        </div>
        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename={`relatorio-${(vendor?.name || 'vendedor').replace(/\s+/g, '-').toLowerCase()}.pdf`} />
      </div>
    </div>
  );
}

function AdminScreen({ stores, vendors, representantes, gerentes, products, orders, metas, notifications, markNotificationsRead, updateStores, updateVendors, updateRepresentantes, updateGerentes, updateMetas, saveProduct, deleteProductById, productOptions, addProductOption, categoryApi, adminTab, setAdminTab, adminPin, updateAdminPin, branding, updateBranding, setScreen, pdfLibReady, convertToPedido, deleteOrder, deleteOrders, markCommissionPaid, refreshAll, refreshing, logout, onOpenOrder }) {
  const cadastroTabs = ['produtos', 'lojas', 'vendedores', 'representantes', 'gerentes', 'metas', 'config'];
  const isCadastroTab = cadastroTabs.includes(adminTab);
  const allStoreIds = stores.map(s => s.id);
  const unreadPedidos = notifications.filter(n => allStoreIds.includes(n.storeId) && !n.readAdmin).length;

  const goToPedidos = () => {
    setAdminTab('pedidos');
    if (unreadPedidos > 0) markNotificationsRead(allStoreIds, 'admin');
  };

  return (
    <div className="screen">
      <header className="topbar">
        <div className="topbar-title">Administração</div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={refreshAll} title="Atualizar dados" disabled={refreshing}><RefreshCw size={18} className={refreshing ? 'spin' : ''} /></button>
          <div className="notif-wrap">
            <button className={adminTab === 'pedidos' ? 'icon-btn active' : 'icon-btn'} onClick={goToPedidos} title="Pedidos">
              <Receipt size={18} />
              {unreadPedidos > 0 && <span className="notif-badge">{unreadPedidos}</span>}
            </button>
          </div>
          <button className={adminTab === 'orcamentos' ? 'icon-btn active' : 'icon-btn'} onClick={() => setAdminTab('orcamentos')} title="Orçamentos"><FileText size={18} /></button>
          <button className={adminTab === 'relatorios' ? 'icon-btn active' : 'icon-btn'} onClick={() => setAdminTab('relatorios')} title="Relatórios"><BarChart3 size={18} /></button>
          <button className={isCadastroTab ? 'icon-btn active' : 'icon-btn'} onClick={() => setAdminTab('produtos')} title="Cadastros"><Settings size={18} /></button>
          <button className="icon-btn" onClick={logout} title="Sair"><LogOut size={18} /></button>
        </div>
      </header>
      {(() => { const d = daysSinceFileBackup(); return (d === null || d >= 7) ? (
        <div style={{ margin: '8px 12px 0', padding: '8px 12px', background: '#fff4d6', border: '1px solid #e8d59a', borderRadius: 6, fontSize: 13 }}>
          {d === null ? 'Você ainda não baixou a cópia de segurança neste aparelho.' : `Faz ${d} dias que você não baixa a cópia de segurança.`}{' '}
          <button type="button" onClick={() => setAdminTab('config')} style={linkBtnStyle}>Baixar agora (Config)</button>
        </div>) : null; })()}
      {isCadastroTab && (
        <div className="tabs wrap">
          <button className={adminTab === 'produtos' ? 'tab active' : 'tab'} onClick={() => setAdminTab('produtos')}><Package size={14} /> Produtos</button>
          <button className={adminTab === 'lojas' ? 'tab active' : 'tab'} onClick={() => setAdminTab('lojas')}><Store size={14} /> Lojas</button>
          <button className={adminTab === 'vendedores' ? 'tab active' : 'tab'} onClick={() => setAdminTab('vendedores')}><Users size={14} /> Vendedores{vendors.filter(v => v.status === 'pendente').length > 0 ? ` (${vendors.filter(v => v.status === 'pendente').length} novo)` : ''}</button>
          <button className={adminTab === 'representantes' ? 'tab active' : 'tab'} onClick={() => setAdminTab('representantes')}><UserCog size={14} /> Representantes</button>
          <button className={adminTab === 'gerentes' ? 'tab active' : 'tab'} onClick={() => setAdminTab('gerentes')}><UserCog size={14} /> Gerentes{gerentes.filter(g => g.status === 'pendente').length > 0 ? ` (${gerentes.filter(g => g.status === 'pendente').length} novo)` : ''}</button>
          <button className={adminTab === 'metas' ? 'tab active' : 'tab'} onClick={() => setAdminTab('metas')}><TrendingUp size={14} /> Metas</button>
          <button className={adminTab === 'config' ? 'tab active' : 'tab'} onClick={() => setAdminTab('config')}><Settings size={14} /> Config</button>
        </div>
      )}
      <div className="admin-body">
        {adminTab === 'produtos' && <ProductsAdmin products={products} saveProduct={saveProduct} deleteProductById={deleteProductById} productOptions={productOptions} addProductOption={addProductOption} categoryApi={categoryApi} refreshAll={refreshAll} />}
        {adminTab === 'lojas' && <StoresAdmin stores={stores} updateStores={updateStores} vendors={vendors} representantes={representantes} />}
        {adminTab === 'vendedores' && <VendorsAdmin vendors={vendors} stores={stores} updateVendors={updateVendors} orders={orders} />}
        {adminTab === 'representantes' && <RepresentantesAdmin representantes={representantes} stores={stores} updateRepresentantes={updateRepresentantes} />}
        {adminTab === 'gerentes' && <GerentesAdmin gerentes={gerentes} stores={stores} updateGerentes={updateGerentes} />}
        {adminTab === 'metas' && <MetasAdmin metas={metas} stores={stores} vendors={vendors} updateMetas={updateMetas} />}
        {adminTab === 'pedidos' && <OrdersListAdmin orders={orders} stores={stores} vendors={vendors} representantes={representantes} pdfLibReady={pdfLibReady} convertToPedido={convertToPedido} deleteOrder={deleteOrder} deleteOrders={deleteOrders} onOpenOrder={onOpenOrder} branding={branding} markCommissionPaid={markCommissionPaid} fixedStatus="pedido" />}
        {adminTab === 'orcamentos' && <OrdersListAdmin orders={orders} stores={stores} vendors={vendors} representantes={representantes} pdfLibReady={pdfLibReady} convertToPedido={convertToPedido} deleteOrder={deleteOrder} deleteOrders={deleteOrders} onOpenOrder={onOpenOrder} branding={branding} markCommissionPaid={markCommissionPaid} fixedStatus="orcamento" />}
        {adminTab === 'relatorios' && <RelatoriosAdmin orders={orders} stores={stores} vendors={vendors} representantes={representantes} products={products} pdfLibReady={pdfLibReady} branding={branding} />}
        {adminTab === 'config' && <><ConfigAdmin adminPin={adminPin} updateAdminPin={updateAdminPin} branding={branding} updateBranding={updateBranding} /><BackupRestore onDone={refreshAll} /><FileBackup onDone={refreshAll} /></>}
      </div>
    </div>
  );
}

function ManagedSelect({ label, value, onChange, options, onAddOption }) {
  const [adding, setAdding] = useState(false);
  const [newValue, setNewValue] = useState('');
  const ADD_FLAG = '__add_new__';

  const handleChange = (e) => {
    if (e.target.value === ADD_FLAG) { setAdding(true); return; }
    onChange(e.target.value);
  };
  const confirmAdd = () => {
    const clean = newValue.trim();
    if (!clean) { setAdding(false); return; }
    onAddOption(clean);
    onChange(clean);
    setNewValue('');
    setAdding(false);
  };

  return (
    <label>
      {label}
      {!adding ? (
        <select value={value} onChange={handleChange}>
          <option value="">Selecione</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
          <option value={ADD_FLAG}>➕ Adicionar novo…</option>
        </select>
      ) : (
        <div style={{ display: 'flex', gap: 6 }}>
          <input autoFocus value={newValue} onChange={e => setNewValue(e.target.value)} placeholder={`Novo ${label.toLowerCase()}`} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmAdd(); } }} />
          <button type="button" className="btn-secondary small" onClick={confirmAdd}>Adicionar</button>
          <button type="button" className="btn-secondary small" onClick={() => { setAdding(false); setNewValue(''); }}>Cancelar</button>
        </div>
      )}
    </label>
  );
}

function InfoDocsAdmin() {
  const [docs, setDocs] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    (async () => {
      const list = await loadInfoDocs();
      if (list === null) setLoadError(true); else setDocs(list);
    })();
  }, []);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (file.type !== 'application/pdf') { setError('Envie um arquivo em PDF.'); return; }
    let dataUrl;
    try { dataUrl = await fileToDataUrl(file); }
    catch { setError('Esse PDF é muito grande — use um arquivo de até 700 KB.'); return; }
    const finalName = name.trim() || file.name.replace(/\.pdf$/i, '');
    setBusy(true);
    try {
      const next = await addInfoDoc(finalName, file.name, dataUrl);
      setDocs(next); setName('');
    } catch (err) {
      console.error(err);
      setError('Não foi possível salvar agora. Verifique a conexão e tente de novo.');
    }
    setBusy(false);
  };

  const remove = async (d) => {
    if (!window.confirm(`Remover "${d.name}"?`)) return;
    setBusy(true); setError('');
    try { setDocs(await removeInfoDoc(d.id)); }
    catch (err) { console.error(err); setError('Não foi possível remover agora. Tente de novo.'); }
    setBusy(false);
  };

  return (
    <div className="admin-form" style={{ marginBottom: 16 }}>
      <h4 style={{ margin: '0 0 4px' }}>Informativos e fichas técnicas (PDF)</h4>
      <p className="hint">Esses PDFs aparecem para os vendedores no ícone de pasta, no topo do catálogo. Cada PDF até 700 KB.</p>
      {loadError && <div className="error">Não foi possível carregar a lista agora. Atualize a página.</div>}
      {!loadError && docs === null && <p className="hint">Carregando…</p>}
      {docs && docs.length === 0 && <p className="hint">Nenhum documento cadastrado ainda.</p>}
      {docs && docs.map(d => (
        <p key={d.id} className="hint" style={{ margin: '2px 0' }}>
          <FileText size={13} /> {d.name} — <button type="button" onClick={() => remove(d)} disabled={busy} style={linkBtnStyle}>remover</button>
        </p>
      ))}
      {docs && (
        <>
          <label>Nome do documento (como o vendedor vai ver)
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Ficha técnica — Cimentício" />
          </label>
          <button type="button" className="file-label" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>
            <FileText size={16} /> {busy ? 'Salvando…' : 'Escolher PDF e adicionar'}
          </button>
          <input ref={fileRef} type="file" accept="application/pdf" onChange={onFile} style={{ display: 'none' }} />
        </>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
}

function CategoryManager({ products, productOptions, categoryApi }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = [...(productOptions.categorias || [])].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  const count = (c) => products.filter(p => (p.category || '').trim().toUpperCase() === c.trim().toUpperCase()).length;
  const rename = async (c) => {
    const novo = window.prompt(`Novo nome para "${c}":\n(Todos os produtos dessa categoria serão atualizados.)`, c);
    if (!novo || !novo.trim() || novo.trim() === c) return;
    setBusy(true); await categoryApi.renameCategory(c, novo); setBusy(false);
  };
  const remove = async (c) => {
    if (!window.confirm(`Apagar a categoria "${c}"?`)) return;
    setBusy(true); const used = await categoryApi.deleteCategory(c); setBusy(false);
    if (used > 0) window.alert(`Não dá para apagar: ainda há ${used} produto(s) em "${c}". Renomeie a categoria (para juntar com outra) ou mude os produtos antes.`);
  };
  return (
    <div style={{ margin: '4px 0' }}>
      <button type="button" onClick={() => setOpen(o => !o)} style={{ background: 'none', border: 'none', color: '#2563eb', textDecoration: 'underline', cursor: 'pointer', padding: 0, font: 'inherit', fontSize: 13 }}>
        {open ? 'Fechar categorias' : 'Editar / apagar categorias'}
      </button>
      {open && (
        <div style={{ marginTop: 6 }}>
          {list.map(c => (
            <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
              <span style={{ flex: 1, fontSize: 13 }}>{c} <span className="muted">({count(c)})</span></span>
              <button type="button" className="icon-btn" disabled={busy} onClick={() => rename(c)} title="Renomear">✎</button>
              <button type="button" className="icon-btn" disabled={busy} onClick={() => remove(c)} title="Apagar"><Trash2 size={14} /></button>
            </div>
          ))}
          <p className="hint">Para criar uma categoria nova, use "➕ Nova categoria…" na lista acima.</p>
        </div>
      )}
    </div>
  );
}

function CategoryPicker({ value, onChange, options, onAddCategory }) {
  const [adding, setAdding] = useState(false);
  const [newValue, setNewValue] = useState('');
  const ADD_FLAG = '__add_new__';
  const list = [...options];
  const cur = (value || '').trim();
  if (cur && !list.some(o => o.toUpperCase() === cur.toUpperCase())) list.push(cur);
  list.sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  const selected = list.find(o => o.toUpperCase() === cur.toUpperCase()) || '';
  const confirmAdd = () => {
    const clean = newValue.trim();
    if (clean) { onChange(clean); if (onAddCategory) onAddCategory(clean); }
    setNewValue(''); setAdding(false);
  };
  return (
    <label>Categoria
      {!adding ? (
        <select value={selected} onChange={e => { if (e.target.value === ADD_FLAG) setAdding(true); else onChange(e.target.value); }}>
          <option value="">Selecione a categoria</option>
          {list.map(o => <option key={o} value={o}>{o}</option>)}
          <option value={ADD_FLAG}>➕ Nova categoria…</option>
        </select>
      ) : (
        <div style={{ display: 'flex', gap: 6 }}>
          <input autoFocus value={newValue} onChange={e => setNewValue(e.target.value)} placeholder="Nome da nova categoria"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmAdd(); } }} />
          <button type="button" className="btn-secondary small" onClick={confirmAdd}>Adicionar</button>
          <button type="button" className="btn-secondary small" onClick={() => { setAdding(false); setNewValue(''); }}>Cancelar</button>
        </div>
      )}
    </label>
  );
}

function BackupRestore({ onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState('');
  const NOMES = { vendors: 'Vendedores', stores: 'Lojas', representantes: 'Representantes', gerentes: 'Gerentes', productIndex: 'Lista de produtos do catálogo' };
  const scan = async () => {
    setBusy(true); setMsg('');
    try {
      const docs = await storage.listByPrefix('backup:');
      const rows = docs.map(d => {
        const [, key, ...rest] = d.key.split(':');
        let n = null; try { const v = JSON.parse(d.value); n = Array.isArray(v) ? v.length : null; } catch {}
        return { docKey: d.key, key, date: rest.join(':'), count: n, value: d.value };
      }).filter(r => NOMES[r.key]).sort((a, b) => b.date.localeCompare(a.date));
      setList(rows);
    } catch (e) { console.error(e); setMsg('Não foi possível consultar as cópias agora.'); }
    setBusy(false);
  };
  const restaurar = async (r) => {
    if (!window.confirm(`Restaurar "${NOMES[r.key]}" para a cópia de ${r.date} (${r.count ?? '?'} item(ns))? O que está gravado agora será substituído (uma cópia dele fica guardada).`)) return;
    setBusy(true);
    try {
      const cur = await storage.get(r.key);
      if (cur && cur.value) await storage.set(`backup:${r.key}:antes-${Date.now()}`, cur.value);
      await storage.set(r.key, r.value);
      setMsg(`"${NOMES[r.key]}" restaurado.`);
      await scan(); if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível restaurar agora: ' + ((e && (e.code || e.message)) || 'erro')); setBusy(false); }
  };
  return (
    <div className="admin-form" style={{ marginTop: 16 }}>
      <button className="btn-secondary" onClick={() => { const n = !open; setOpen(n); if (n && !list) scan(); }}>{open ? 'Fechar cópias de segurança' : 'Cópias de segurança (restaurar)'}</button>
      {open && (
        <div style={{ marginTop: 10 }}>
          <p className="hint">Todo dia, antes da primeira alteração em vendedores, lojas, representantes, gerentes e na lista de produtos, o app guarda uma cópia. Se algo sumir, restaure aqui.</p>
          {msg && <p className="hint">{msg}</p>}
          {busy && <p className="hint">Consultando…</p>}
          {list && list.length === 0 && <p className="hint">Ainda não há cópias. Elas começam a ser feitas a partir da próxima alteração.</p>}
          <div className="admin-list">
            {(list || []).map(r => (
              <div key={r.docKey} className="admin-list-item" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="admin-list-info" style={{ minWidth: 160 }}>
                  <div>{NOMES[r.key]}</div>
                  <div className="muted">Cópia de {r.date.replace('antes-', 'antes de restaurar · ')} · {r.count ?? '?'} item(ns)</div>
                </div>
                <button className="btn-secondary small" disabled={busy} onClick={() => restaurar(r)}>Restaurar</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


// ---- Cópia de segurança em arquivo (fica com você, fora do banco de dados) ----
const FILE_BACKUP_KEY = 'ultimaCopiaArquivo';
function daysSinceFileBackup() {
  try { const t = Number(localStorage.getItem(FILE_BACKUP_KEY) || 0); return t ? Math.floor((Date.now() - t) / 86400000) : null; } catch (e) { return null; }
}
function FileBackup({ onDone }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const baixar = async () => {
    setBusy(true); setMsg('Lendo todos os dados…');
    try {
      const docs = await storage.listByPrefix('');
      const keep = docs.filter(d => !d.key.startsWith('backup:') && !d.key.startsWith('infoDoc:'));
      const data = {};
      keep.forEach(d => { data[d.key] = d.value; });
      const nVend = (() => { try { return JSON.parse(data.vendors || '[]').length; } catch (e) { return 0; } })();
      const nProd = Object.keys(data).filter(k => k.startsWith('product:')).length;
      if (!nVend && !nProd) { setMsg('Não achei dados para guardar. Atualize a página e tente de novo.'); setBusy(false); return; }
      const payload = JSON.stringify({ app: 'catalogo-tsx', versao: 1, data: new Date().toISOString(), docs: data });
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `copia-seguranca-tsx-${todayStr()}.json`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      try { localStorage.setItem(FILE_BACKUP_KEY, String(Date.now())); } catch (e) { /* ignora */ }
      setMsg(`Cópia baixada: ${nVend} vendedor(es), ${nProd} produto(s) e todos os pedidos e cadastros. Guarde o arquivo no celular/computador (ou mande para o seu e-mail).`);
      if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível gerar a cópia agora: ' + ((e && (e.code || e.message)) || 'erro')); }
    setBusy(false);
  };
  const restaurar = async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    setBusy(true); setMsg('Lendo o arquivo…');
    try {
      const txt = await f.text();
      const obj = JSON.parse(txt);
      if (!obj || obj.app !== 'catalogo-tsx' || !obj.docs) throw new Error('Esse arquivo não é uma cópia de segurança deste app.');
      const docs = obj.docs;
      const cnt = (k) => { try { return JSON.parse(docs[k] || '[]').length; } catch (e) { return 0; } };
      const nProd = Object.keys(docs).filter(k => k.startsWith('product:')).length;
      const resumo = `Vendedores: ${cnt('vendors')}\nLojas: ${cnt('stores')}\nRepresentantes: ${cnt('representantes')}\nGerentes: ${cnt('gerentes')}\nProdutos: ${nProd}\nPedidos/orçamentos: ${cnt('orders')}`;
      const dt = obj.data ? new Date(obj.data).toLocaleString('pt-BR') : '?';
      if (!window.confirm(`Restaurar a cópia feita em ${dt}?\n\n${resumo}\n\nIsso substitui os dados atuais por esses. Uma cópia do que está gravado agora fica guardada no app.`)) { setBusy(false); setMsg(''); return; }
      const safeKeys = ['vendors', 'stores', 'representantes', 'gerentes', 'orders', 'productIndex'];
      for (const k of safeKeys) {
        try { const cur = await storage.get(k); if (cur && cur.value) await storage.set(`backup:${k}:antes-${Date.now()}`, cur.value); } catch (e) { /* segue */ }
      }
      let n = 0;
      for (const [k, v] of Object.entries(docs)) {
        if (k === 'productTombstones') continue;
        await storage.set(k, v); n++;
        if (n % 10 === 0) setMsg(`Restaurando… ${n}/${Object.keys(docs).length}`);
      }
      setMsg(`Pronto: ${n} registros restaurados. Feche e abra o app para ver os dados.`);
      if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível restaurar: ' + ((e && e.message) || 'erro')); }
    setBusy(false);
  };
  const dias = daysSinceFileBackup();
  return (
    <div className="admin-form" style={{ marginTop: 16 }}>
      <h4 style={{ margin: '0 0 4px' }}>Cópia de segurança em arquivo</h4>
      <p className="hint">Baixa um arquivo com tudo (vendedores, lojas, representantes, gerentes, produtos com fotos, pedidos e orçamentos). Faça isso toda semana e guarde fora do app. {dias === null ? 'Você ainda não baixou nenhuma neste aparelho.' : dias === 0 ? 'Última cópia neste aparelho: hoje.' : `Última cópia neste aparelho: há ${dias} dia(s).`}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn-secondary" disabled={busy} onClick={baixar}>Baixar cópia de segurança</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>Restaurar de um arquivo</button>
        <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={restaurar} />
      </div>
      {msg && <p className="hint" style={{ marginTop: 8, whiteSpace: 'pre-line' }}>{msg}</p>}
    </div>
  );
}

function ProductDbCheck({ onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState({});
  const readIndex = async () => { const r = await storage.get('productIndex'); return r ? JSON.parse(r.value) : []; };
  const scan = async () => {
    setBusy(true); setMsg('');
    try {
      const idx = await readIndex();
      const docs = await storage.listByPrefix('product:');
      const tomb = new Set(await readTombstones());
      const rows = docs.map(d => { let p = null; try { p = JSON.parse(d.value); } catch {} return { id: d.key.replace('product:', ''), p }; });
      // Restos de produtos já apagados (recriados por alguma cópia antiga do app): remove de vez.
      for (const r of rows) { if (tomb.has(r.id) && r.p && !r.p.deleted) { try { await storage.remove(`product:${r.id}`); } catch {} } }
      const items = rows.filter(r => r.p && !r.p.deleted && !tomb.has(r.id)).map(r => ({ id: r.id, name: r.p.name || '(sem nome)', category: r.p.category || '', tamanho: r.p.tamanho || '', inIndex: idx.includes(r.id) }));
      const missing = idx.filter(id => !items.some(i => i.id === id));
      items.sort((a, b) => a.name.localeCompare(b.name));
      setData({ items, missing, idxLen: idx.length });
    } catch (e) { console.error(e); setMsg('Não foi possível consultar o banco agora: ' + ((e && (e.code || e.message)) || 'erro')); }
    setBusy(false);
  };
  const apagar = async (it) => {
    if (!window.confirm(`Apagar DE VEZ "${it.name}" do banco? Ele some do catálogo de todos.`)) return;
    setBusy(true);
    try {
      const idx = await readIndex();
      await storage.set('productIndex', JSON.stringify(idx.filter(x => x !== it.id)));
      try { await addTombstones([it.id]); } catch (e) { console.error(e); }
      try { await storage.remove(`product:${it.id}`); } catch { await storage.set(`product:${it.id}`, JSON.stringify({ id: it.id, deleted: true })); }
      setMsg(`"${it.name}" apagado.`);
      await scan(); if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível apagar agora: ' + ((e && (e.code || e.message)) || 'erro')); setBusy(false); }
  };
  const apagarSelecionados = async () => {
    const ids = Object.keys(sel).filter(k => sel[k]);
    if (ids.length === 0) return;
    if (!window.confirm(`Apagar DE VEZ ${ids.length} produto(s) do banco? Eles somem do catálogo de todos.`)) return;
    setBusy(true);
    try {
      const idx = await readIndex();
      await storage.set('productIndex', JSON.stringify(idx.filter(x => !ids.includes(x))));
      try { await addTombstones(ids); } catch (e) { console.error(e); }
      for (const id of ids) {
        try { await storage.remove(`product:${id}`); } catch { await storage.set(`product:${id}`, JSON.stringify({ id, deleted: true })); }
      }
      setSel({}); setMsg(`${ids.length} produto(s) apagado(s).`);
      await scan(); if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível apagar agora: ' + ((e && (e.code || e.message)) || 'erro')); setBusy(false); }
  };
  const incluir = async (it) => {
    setBusy(true);
    try {
      const idx = await readIndex();
      if (!idx.includes(it.id)) await storage.set('productIndex', JSON.stringify([...idx, it.id]));
      setMsg(`"${it.name}" incluído no catálogo.`);
      await scan(); if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível incluir agora: ' + ((e && (e.code || e.message)) || 'erro')); setBusy(false); }
  };
  const incluirTodos = async () => {
    const fora = data.items.filter(i => !i.inIndex).map(i => i.id);
    if (fora.length === 0) return;
    if (!window.confirm(`Recolocar ${fora.length} produto(s) no catálogo?`)) return;
    setBusy(true);
    try {
      const idx = await readIndex();
      if (idx.length > 0) await backupOnce('productIndex', JSON.stringify(idx));
      await storage.set('productIndex', JSON.stringify([...idx, ...fora.filter(id => !idx.includes(id))]));
      setMsg(`${fora.length} produto(s) recolocado(s) no catálogo.`);
      await scan(); if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível incluir agora: ' + ((e && (e.code || e.message)) || 'erro')); setBusy(false); }
  };
  const limparFantasmas = async () => {
    setBusy(true);
    try {
      const idx = await readIndex();
      const gone = new Set(data.missing);
      await storage.set('productIndex', JSON.stringify(idx.filter(id => !gone.has(id))));
      setMsg('Lista limpa.');
      await scan(); if (onDone) onDone();
    } catch (e) { console.error(e); setMsg('Não foi possível limpar agora: ' + ((e && (e.code || e.message)) || 'erro')); setBusy(false); }
  };
  return (
    <div className="admin-form" style={{ marginBottom: 16 }}>
      <button className="btn-secondary" onClick={() => { const n = !open; setOpen(n); if (n && !data) scan(); }}>{open ? 'Fechar conferência do banco' : 'Conferir produtos no banco de dados'}</button>
      {open && (
        <div style={{ marginTop: 10 }}>
          <p className="hint">Mostra o que realmente está gravado no banco, que é o que os vendedores enxergam. Use para achar produtos repetidos ou "fantasmas".</p>
          <button className="btn-secondary small" disabled={busy} onClick={scan}>{busy ? 'Consultando…' : 'Atualizar conferência'}</button>
          {msg && <p className="hint">{msg}</p>}
          {data && (
            <>
              <p className="hint"><strong>{data.items.length}</strong> produto(s) gravado(s) no banco · <strong>{data.items.filter(i => i.inIndex).length}</strong> aparecendo no catálogo · <strong>{data.items.filter(i => !i.inIndex).length}</strong> fora do catálogo</p>
              {data.items.some(i => !i.inIndex) && (
                <button className="btn-primary small" disabled={busy} onClick={incluirTodos} style={{ marginBottom: 8 }}>Recolocar no catálogo todos os que estão fora ({data.items.filter(i => !i.inIndex).length})</button>
              )}
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Pesquisar pelo nome (ex: atermico)" style={{ marginBottom: 8 }} />
              {Object.values(sel).some(Boolean) && (
                <button className="btn-primary small" disabled={busy} onClick={apagarSelecionados} style={{ marginBottom: 8 }}>Apagar de vez os selecionados ({Object.values(sel).filter(Boolean).length})</button>
              )}
              <div className="admin-list">
                {data.items.filter(it => !q.trim() || (it.name + ' ' + it.category).toLowerCase().includes(q.trim().toLowerCase())).map(it => (
                  <div key={it.id} className="admin-list-item" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <input type="checkbox" checked={!!sel[it.id]} onChange={() => setSel({ ...sel, [it.id]: !sel[it.id] })} style={{ flexShrink: 0 }} />
                    <div className="admin-list-info" style={{ minWidth: 160 }}>
                      <div>{it.name}</div>
                      <div className="muted">{it.category}{it.tamanho ? ` · ${it.tamanho}` : ''} · {it.inIndex ? 'aparece no catálogo' : 'FORA do catálogo'} · código {it.id}</div>
                    </div>
                    {!it.inIndex && <button className="btn-secondary small" disabled={busy} onClick={() => incluir(it)}>Incluir</button>}
                    <button className="btn-secondary small" disabled={busy} onClick={() => apagar(it)}>Apagar de vez</button>
                  </div>
                ))}
              </div>
              {data.missing.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <p className="hint">{data.missing.length} item(ns) da lista do catálogo não têm produto gravado (sobras sem efeito).</p>
                  <button className="btn-secondary small" disabled={busy} onClick={limparFantasmas}>Limpar sobras</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ProductsAdmin({ products, saveProduct, deleteProductById, productOptions, addProductOption, categoryApi, refreshAll }) {
  const empty = { id: null, name: '', category: '', price: '', unidade: 'm2', photo: '', active: true, peso: '', tamanho: '', acabamento: '', cor: '', qtdEmbalagem: '', qtdCaixa: '', caixaNaoSeAplica: false };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);
  const [listSearch, setListSearch] = useState('');
  const [selected, setSelected] = useState({});
  const [bulkCat, setBulkCat] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState('');
  const migrating = useRef(false);
  useEffect(() => {
    if (!productOptions.categoriasMigradas && !migrating.current) { migrating.current = true; categoryApi.migrateCategorias(); }
  }, []);
  const visibleProducts = products.filter(p => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return true;
    return (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q) || (p.tamanho || '').toLowerCase().includes(q);
  });

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError('');
    try {
      const dataUrl = await resizeImage(file);
      setForm(f => ({ ...f, photo: dataUrl }));
    } catch (err) {
      console.error(err);
      setPhotoError('Não foi possível carregar essa imagem. Tente outro arquivo (JPG ou PNG).');
    }
    e.target.value = '';
  };
  const save = async () => {
    if (!form.name.trim() || !form.price) return;
    const payload = { ...form, category: (form.category || '').trim(), price: Number(form.price), qtdCaixa: form.caixaNaoSeAplica ? '' : form.qtdCaixa, id: editingId || uid() };
    setSaving(true);
    await saveProduct(payload);
    setSaving(false);
    setForm(empty); setEditingId(null);
  };
  const edit = (p) => { setForm({ ...empty, ...p, unidade: productUnit(p), price: String(p.price) }); setEditingId(p.id); };
  const remove = (id) => deleteProductById(id);
  const selectedIds = Object.keys(selected).filter(id => selected[id] && products.some(p => p.id === id));
  const allVisibleSelected = visibleProducts.length > 0 && visibleProducts.every(p => selected[p.id]);
  const toggleOne = (id) => setSelected(s => ({ ...s, [id]: !s[id] }));
  const toggleAllVisible = () => {
    setSelected(s => {
      const n = { ...s };
      const target = !allVisibleSelected;
      visibleProducts.forEach(p => { n[p.id] = target; });
      return n;
    });
  };
  const moveSelected = async () => {
    if (!bulkCat || selectedIds.length === 0 || bulkBusy) return;
    if (!window.confirm(`Mover ${selectedIds.length} produto(s) para a categoria "${bulkCat}"?`)) return;
    setBulkBusy(true); setBulkMsg('');
    let ok = 0;
    for (const id of selectedIds) {
      const p = products.find(x => x.id === id);
      if (!p) continue;
      try { await saveProduct({ ...p, category: bulkCat }); ok++; } catch (e) { console.error(e); }
    }
    setBulkBusy(false);
    setSelected({});
    setBulkMsg(ok === selectedIds.length ? `${ok} produto(s) movido(s) para ${bulkCat}.` : `${ok} de ${selectedIds.length} movido(s). Alguns falharam — tente de novo.`);
  };

  return (
    <div>
      <InfoDocsAdmin />
      <div className="admin-form">
        <label>Nome
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Porcelanato Carrara 60x60" />
        </label>
        <CategoryPicker value={form.category} onChange={v => setForm({ ...form, category: v })} options={productOptions.categorias || []} onAddCategory={v => addProductOption('categorias', v)} />
        <CategoryManager products={products} productOptions={productOptions} categoryApi={categoryApi} />
        <label>Preço (R$)
          <input type="number" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="0,00" />
        </label>
        <label>Unidade de medida (preço e quantidade)
          <select value={form.unidade || 'm2'} onChange={e => setForm({ ...form, unidade: e.target.value })}>
            {UNIT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Tamanho
          <input value={form.tamanho} onChange={e => setForm({ ...form, tamanho: e.target.value })} placeholder="Ex: 60x60cm" />
        </label>
        {isCimenticio(form.category) && (
          <>
            <ManagedSelect label="Acabamento" value={form.acabamento} onChange={v => setForm({ ...form, acabamento: v })} options={productOptions.acabamentos} onAddOption={v => addProductOption('acabamentos', v)} />
            <ManagedSelect label="Cor" value={form.cor} onChange={v => setForm({ ...form, cor: v })} options={productOptions.cores} onAddOption={v => addProductOption('cores', v)} />
          </>
        )}
        <label>Peso (kg)
          <input type="number" step="0.01" value={form.peso} onChange={e => setForm({ ...form, peso: e.target.value })} placeholder="Ex: 22" />
        </label>
        <label>Quantidade por embalagem
          <input type="number" value={form.qtdEmbalagem} onChange={e => setForm({ ...form, qtdEmbalagem: e.target.value })} placeholder="Ex: 4" />
        </label>
        <label>Quantidade por caixa
          <input type="number" value={form.qtdCaixa} disabled={form.caixaNaoSeAplica} onChange={e => setForm({ ...form, qtdCaixa: e.target.value })} placeholder="Ex: 8" />
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={form.caixaNaoSeAplica} onChange={e => setForm({ ...form, caixaNaoSeAplica: e.target.checked, qtdCaixa: e.target.checked ? '' : form.qtdCaixa })} />
          Não se aplica (produto não vem em caixa)
        </label>
        <button type="button" className="file-label" onClick={() => fileInputRef.current && fileInputRef.current.click()}>
          <ImagePlus size={16} /> {form.photo ? 'Trocar foto' : 'Adicionar foto'}
        </button>
        <input ref={fileInputRef} type="file" accept="image/*" onChange={onPhoto} style={{ display: 'none' }} />
        {photoError && <div className="error">{photoError}</div>}
        {form.photo && <img className="preview-thumb" src={form.photo} alt="" />}
        <div className="admin-form-actions">
          <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Salvando…' : (editingId ? 'Salvar alterações' : 'Adicionar produto')}</button>
          {editingId && <button className="btn-secondary" onClick={() => { setForm(empty); setEditingId(null); }}>Cancelar</button>}
        </div>
      </div>
      <div className="search-row" style={{ margin: '16px 0 8px' }}>
        <Search size={16} />
        <input placeholder="Pesquisar produto cadastrado (nome, categoria ou tamanho)…" value={listSearch} onChange={e => setListSearch(e.target.value)} />
      </div>
      {listSearch.trim() && <p className="hint">{visibleProducts.length} de {products.length} produto(s)</p>}
      {visibleProducts.length > 0 && (
        <div className="admin-form" style={{ margin: '8px 0', padding: 10 }}>
          <label className="checkbox-row">
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} />
            Selecionar todos {listSearch.trim() ? 'os encontrados' : 'da lista'} ({visibleProducts.length})
          </label>
          {selectedIds.length > 0 && (
            <>
              <p className="hint">{selectedIds.length} selecionado(s)</p>
              <label>Mover selecionados para a categoria
                <select value={bulkCat} onChange={e => setBulkCat(e.target.value)}>
                  <option value="">Escolha a categoria…</option>
                  {(productOptions.categorias || []).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <div className="admin-form-actions">
                <button className="btn-primary" disabled={!bulkCat || bulkBusy} onClick={moveSelected}>{bulkBusy ? 'Movendo…' : 'Mover selecionados'}</button>
                <button className="btn-secondary" disabled={bulkBusy} onClick={() => setSelected({})}>Limpar seleção</button>
              </div>
            </>
          )}
          {bulkMsg && <p className="hint">{bulkMsg}</p>}
        </div>
      )}
      <div className="admin-form" style={{ marginBottom: 16 }}>
        <h4 style={{ margin: '0 0 4px' }}>Catálogo de produtos em PDF</h4>
        <p className="hint">Gera na hora um catálogo bonito com todos os produtos ativos e as fotos cadastradas. Vendedores, representantes e gerentes também baixam pelo ícone de pasta.</p>
        <CatalogDownloadItems variant="card" />
      </div>
      <ProductDbCheck onDone={refreshAll} />
      <div className="admin-list">
        {visibleProducts.map(p => (
          <div key={p.id} className="admin-list-item">
            <input type="checkbox" checked={!!selected[p.id]} onChange={() => toggleOne(p.id)} style={{ marginRight: 8, flexShrink: 0 }} />
            <div className="admin-list-photo">{p.photo ? <img src={p.photo} alt="" loading="lazy" decoding="async" /> : <Package size={16} />}</div>
            <div className="admin-list-info">
              <div>{p.name}</div>
              <div className="muted">{p.category} · {currency(p.price)} / {unitShort(productUnit(p))}</div>
              {productSpecsLine(p) && <div className="muted">{productSpecsLine(p)}</div>}
            </div>
            <button className="icon-btn" onClick={() => edit(p)}>✎</button>
            <button className="icon-btn" onClick={() => remove(p.id)}><Trash2 size={16} /></button>
          </div>
        ))}
        {products.length === 0 && <p className="hint">Nenhum produto cadastrado ainda.</p>}
        {products.length > 0 && visibleProducts.length === 0 && <p className="hint">Nenhum produto encontrado para essa pesquisa.</p>}
      </div>
    </div>
  );
}

function StoresAdmin({ stores, updateStores, vendors, representantes }) {
  const empty = { id: null, name: '', endereco: '', commissionPercent: '', representanteId: '', representanteCommissionPercent: '', modalidade: 'representacao', descontoRevenda: '', whatsappPedidos: '' };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const save = () => {
    if (!form.name.trim()) return;
    const payload = { ...form, commissionPercent: Number(form.commissionPercent) || 0, representanteCommissionPercent: Number(form.representanteCommissionPercent) || 0, descontoRevenda: Number(form.descontoRevenda) || 0 };
    if (editingId) updateStores(current => current.map(s => s.id === editingId ? { ...payload, id: editingId } : s));
    else updateStores(current => [...current, { ...payload, id: uid() }]);
    setForm(empty); setEditingId(null);
  };
  const edit = (s) => { setForm({ ...empty, ...s, commissionPercent: String(s.commissionPercent), representanteCommissionPercent: String(s.representanteCommissionPercent || ''), descontoRevenda: String(s.descontoRevenda || ''), modalidade: s.modalidade || 'representacao' }); setEditingId(s.id); };
  const remove = (id) => updateStores(current => current.filter(s => s.id !== id));
  return (
    <div>
      <div className="admin-form">
        <label>Nome da loja
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Loja Centro" />
        </label>
        <label>Endereço completo
          <input value={form.endereco} onChange={e => setForm({ ...form, endereco: e.target.value })} placeholder="Rua, número, bairro, cidade, estado, CEP" />
        </label>
        <label>Modalidade
          <select value={form.modalidade} onChange={e => setForm({ ...form, modalidade: e.target.value })}>
            <option value="representacao">Representação</option>
            <option value="revenda">Revenda</option>
          </select>
        </label>
        {form.modalidade === 'revenda' && (
          <label>Desconto de revenda da loja (%) — aplicado automaticamente em todo orçamento
            <input type="number" step="0.1" value={form.descontoRevenda} onChange={e => setForm({ ...form, descontoRevenda: e.target.value })} placeholder="Ex: 10" />
          </label>
        )}
        <label>Comissão da loja (%)
          <input type="number" step="0.1" value={form.commissionPercent} onChange={e => setForm({ ...form, commissionPercent: e.target.value })} placeholder="Ex: 3" />
        </label>
        <label>Representante que atende esta loja
          <select value={form.representanteId} onChange={e => setForm({ ...form, representanteId: e.target.value })}>
            <option value="">Nenhum (atendida por vendedor próprio)</option>
            {representantes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        {!form.representanteId && (
          <label>WhatsApp que recebe o aviso de pedido fechado (opcional)
            <input value={form.whatsappPedidos || ''} onChange={e => setForm({ ...form, whatsappPedidos: e.target.value })} placeholder="(00) 00000-0000" inputMode="tel" />
            <span className="hint">Como esta loja não tem representante, o aviso do pedido vai para este número.</span>
          </label>
        )}
        {form.representanteId && (
          <label>Comissão do representante sobre esta loja (%)
            <input type="number" step="0.1" value={form.representanteCommissionPercent} onChange={e => setForm({ ...form, representanteCommissionPercent: e.target.value })} placeholder="Ex: 4" />
          </label>
        )}
        <div className="admin-form-actions">
          <button className="btn-primary" onClick={save}>{editingId ? 'Salvar alterações' : 'Adicionar loja'}</button>
          {editingId && <button className="btn-secondary" onClick={() => { setForm(empty); setEditingId(null); }}>Cancelar</button>}
        </div>
        {representantes.length === 0 && <p className="hint">Nenhum representante cadastrado ainda — cadastre primeiro na aba "Representantes" para poder vinculá-lo aqui.</p>}
      </div>
      <div className="admin-list">
        {stores.map(s => {
          const vCount = vendors.filter(v => v.storeId === s.id).length;
          const rep = representantes.find(r => r.id === s.representanteId);
          return (
            <div key={s.id} className="admin-list-item">
              <div className="admin-list-info">
                <div>{s.name} <span className="status-badge status-orcamento" style={{ marginLeft: 6 }}>{s.modalidade === 'revenda' ? 'Revenda' : 'Representação'}</span></div>
                <div className="muted">Comissão: {s.commissionPercent}% · {vCount} vendedor(es){rep ? ` · Representante: ${rep.name} (${s.representanteCommissionPercent || 0}%)` : ''}{s.modalidade === 'revenda' ? ` · Desconto revenda: ${s.descontoRevenda || 0}%` : ''}</div>
                {s.endereco && <div className="muted">{s.endereco}</div>}
                {!rep && s.whatsappPedidos && <div className="muted">Aviso de pedido: {s.whatsappPedidos}</div>}
              </div>
              <button className="icon-btn" onClick={() => edit(s)}>✎</button>
              <button className="icon-btn" onClick={() => remove(s.id)}><Trash2 size={16} /></button>
            </div>
          );
        })}
        {stores.length === 0 && <p className="hint">Nenhuma loja cadastrada ainda.</p>}
      </div>
    </div>
  );
}

function VendorsAdmin({ vendors, stores, updateVendors, orders = [] }) {
  const empty = { id: null, name: '', storeId: '', commissionPercent: '', pin: '' };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const save = () => {
    if (!form.name.trim() || !form.storeId || !form.pin) return;
    if (editingId) updateVendors(current => current.map(v => v.id === editingId ? { ...form, id: editingId, commissionPercent: Number(form.commissionPercent) || 0 } : v));
    else updateVendors(current => [...current, { ...form, id: uid(), commissionPercent: Number(form.commissionPercent) || 0 }]);
    setForm(empty); setEditingId(null);
  };
  const edit = (v) => { setForm({ ...v, commissionPercent: String(v.commissionPercent) }); setEditingId(v.id); };
  const remove = (id) => updateVendors(current => current.filter(v => v.id !== id));
  const pendentes = vendors.filter(v => v.status === 'pendente');
  // Recuperação: vendedores que já fizeram orçamentos/pedidos e não estão mais cadastrados.
  const recuperaveis = (() => {
    const have = new Set(vendors.map(v => v.id));
    const haveKey = new Set(vendors.map(v => `${v.storeId}|${(v.name || '').trim().toLowerCase()}`));
    const map = new Map();
    [...orders].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).forEach(o => {
      if (!o.vendorId || !o.vendorName || have.has(o.vendorId)) return;
      if (haveKey.has(`${o.storeId}|${(o.vendorName || '').trim().toLowerCase()}`)) return;
      map.set(o.vendorId, { id: o.vendorId, name: o.vendorName, storeId: o.storeId, commissionPercent: Number(o.commissionVendorPercent) || 0, pin: '1234', status: 'ativo', createdAt: new Date().toISOString() });
    });
    return [...map.values()].filter(v => stores.some(s => s.id === v.storeId));
  })();
  const recuperar = async () => {
    if (!window.confirm(`Recadastrar ${recuperaveis.length} vendedor(es) a partir dos pedidos antigos? Eles entram com o PIN 1234 e a última comissão usada. Depois você ajusta o que precisar.`)) return;
    try { await updateVendors(current => [...current, ...recuperaveis.filter(r => !current.some(c => c.id === r.id))]); window.alert('Vendedores recadastrados. Confira a lista abaixo.'); }
    catch (e) { window.alert('Não foi possível recuperar agora. Tente novamente.'); }
  };
  const [aprovComm, setAprovComm] = useState({});
  const aprovar = async (v) => {
    const pct = Number(String(aprovComm[v.id] ?? '').replace(',', '.'));
    if (aprovComm[v.id] === undefined || aprovComm[v.id] === '' || isNaN(pct)) { window.alert('Digite a comissão (%) deste vendedor antes de aprovar.'); return; }
    try { await updateVendors(current => current.map(x => x.id === v.id ? { ...x, status: 'ativo', commissionPercent: pct } : x)); }
    catch (e) { window.alert('Não foi possível aprovar agora. Tente novamente.'); }
  };
  const recusar = async (v) => {
    if (!window.confirm(`Recusar e apagar o cadastro de ${v.name}?`)) return;
    try { await updateVendors(current => current.filter(x => x.id !== v.id)); } catch (e) { window.alert('Não foi possível apagar agora. Tente novamente.'); }
  };
  return (
    <div>
      {recuperaveis.length > 0 && (
        <div className="admin-form" style={{ marginBottom: 16 }}>
          <strong>Vendedores encontrados nos pedidos antigos ({recuperaveis.length})</strong>
          <p className="hint">Estes vendedores já fizeram orçamentos ou pedidos, mas não estão mais cadastrados. Dá para recadastrar todos de uma vez, com o PIN 1234 e a última comissão usada.</p>
          <div className="muted" style={{ marginBottom: 8 }}>{recuperaveis.map(v => `${v.name} (${stores.find(s => s.id === v.storeId)?.name || '—'})`).join(' · ')}</div>
          <button className="btn-primary" onClick={recuperar}>Recuperar estes vendedores</button>
        </div>
      )}
      {pendentes.length > 0 && (
        <div className="admin-form" style={{ marginBottom: 16 }}>
          <strong>Cadastros aguardando aprovação ({pendentes.length})</strong>
          {pendentes.map(v => (
            <div key={v.id} className="admin-list-item" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="admin-list-info" style={{ minWidth: 160 }}>
                <div>{v.name}</div>
                <div className="muted">{stores.find(s => s.id === v.storeId)?.name || '—'}{v.createdAt ? ` · ${new Date(v.createdAt).toLocaleDateString('pt-BR')}` : ''}</div>
              </div>
              <input type="number" step="0.1" style={{ width: 120 }} placeholder="Comissão %" value={aprovComm[v.id] ?? ''} onChange={e => setAprovComm({ ...aprovComm, [v.id]: e.target.value })} />
              <button className="btn-primary small" onClick={() => aprovar(v)}>Aprovar</button>
              <button className="btn-secondary small" onClick={() => recusar(v)}>Recusar</button>
            </div>
          ))}
        </div>
      )}
      <div className="admin-form">
        <label>Nome do vendedor
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Maria Souza" />
        </label>
        <label>Loja
          <select value={form.storeId} onChange={e => setForm({ ...form, storeId: e.target.value })}>
            <option value="">Selecione a loja</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Comissão do vendedor (%)
          <input type="number" step="0.1" value={form.commissionPercent} onChange={e => setForm({ ...form, commissionPercent: e.target.value })} placeholder="Ex: 5" />
        </label>
        <label>PIN de acesso
          <input value={form.pin} onChange={e => setForm({ ...form, pin: e.target.value })} placeholder="Ex: 1234" maxLength={6} />
        </label>
        <div className="admin-form-actions">
          <button className="btn-primary" onClick={save}>{editingId ? 'Salvar alterações' : 'Adicionar vendedor'}</button>
          {editingId && <button className="btn-secondary" onClick={() => { setForm(empty); setEditingId(null); }}>Cancelar</button>}
        </div>
      </div>
      <div className="admin-list">
        {vendors.filter(v => v.status !== 'pendente').map(v => (
          <div key={v.id} className="admin-list-item">
            <div className="admin-list-info"><div>{v.name}</div><div className="muted">{stores.find(s => s.id === v.storeId)?.name || '—'} · Comissão {v.commissionPercent}% · PIN {v.pin}</div></div>
            <button className="icon-btn" onClick={() => edit(v)}>✎</button>
            <button className="icon-btn" onClick={() => remove(v.id)}><Trash2 size={16} /></button>
          </div>
        ))}
        {vendors.filter(v => v.status !== 'pendente').length === 0 && <p className="hint">Nenhum vendedor cadastrado ainda.</p>}
      </div>
    </div>
  );
}

function RepresentantesAdmin({ representantes, stores, updateRepresentantes }) {
  const empty = { id: null, name: '', documento: '', telefone: '', email: '', endereco: '', banco: '', agencia: '', conta: '', tipoConta: '', pix: '', pin: '' };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);

  const save = () => {
    if (!form.name.trim()) return;
    if (editingId) updateRepresentantes(current => current.map(r => r.id === editingId ? { ...form, id: editingId } : r));
    else updateRepresentantes(current => [...current, { ...form, id: uid() }]);
    setForm(empty); setEditingId(null);
  };
  const edit = (r) => { setForm({ ...empty, ...r }); setEditingId(r.id); };
  const remove = (id) => updateRepresentantes(current => current.filter(r => r.id !== id));
  return (
    <div>
      <div className="admin-form">
        <p className="hint">Cadastre aqui os dados do representante. Depois, vá na aba "Lojas" e selecione qual representante atende cada loja (e a comissão dele sobre aquela loja).</p>
        <label>Nome do representante
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Carlos Mendes" />
        </label>
        <label>CPF ou CNPJ
          <input value={form.documento} onChange={e => setForm({ ...form, documento: e.target.value })} placeholder="000.000.000-00 ou 00.000.000/0000-00" />
        </label>
        <label>Telefone
          <input value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} placeholder="(00) 00000-0000" />
        </label>
        <label>E-mail
          <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="representante@email.com.br" />
        </label>
        <label>Endereço
          <input value={form.endereco} onChange={e => setForm({ ...form, endereco: e.target.value })} placeholder="Rua, número, cidade, estado" />
        </label>
        <label>PIN de acesso ao painel do representante
          <input value={form.pin} onChange={e => setForm({ ...form, pin: e.target.value })} placeholder="Ex: 1234" maxLength={6} />
        </label>
        <div className="form-subsection">Dados bancários</div>
        <label>Banco
          <input value={form.banco} onChange={e => setForm({ ...form, banco: e.target.value })} placeholder="Ex: Banco do Brasil" />
        </label>
        <div className="admin-form-actions" style={{ gap: 12 }}>
          <label style={{ flex: 1 }}>Agência
            <input value={form.agencia} onChange={e => setForm({ ...form, agencia: e.target.value })} placeholder="Ex: 1234" />
          </label>
          <label style={{ flex: 1 }}>Conta
            <input value={form.conta} onChange={e => setForm({ ...form, conta: e.target.value })} placeholder="Ex: 12345-6" />
          </label>
        </div>
        <label>Tipo de conta
          <select value={form.tipoConta} onChange={e => setForm({ ...form, tipoConta: e.target.value })}>
            <option value="">Selecione</option>
            <option value="Corrente">Corrente</option>
            <option value="Poupança">Poupança</option>
          </select>
        </label>
        <label>Chave PIX
          <input value={form.pix} onChange={e => setForm({ ...form, pix: e.target.value })} placeholder="CPF/CNPJ, e-mail, telefone ou chave aleatória" />
        </label>
        <div className="admin-form-actions">
          <button className="btn-primary" onClick={save}>{editingId ? 'Salvar alterações' : 'Adicionar representante'}</button>
          {editingId && <button className="btn-secondary" onClick={() => { setForm(empty); setEditingId(null); }}>Cancelar</button>}
        </div>
      </div>
      <div className="admin-list">
        {representantes.map(r => {
          const lojasAtendidas = stores.filter(s => s.representanteId === r.id);
          return (
            <div key={r.id} className="admin-list-item">
              <div className="admin-list-info">
                <div>{r.name}</div>
                <div className="muted">{lojasAtendidas.length > 0 ? lojasAtendidas.map(s => s.name).join(', ') : 'Ainda não vinculado a nenhuma loja'}</div>
                <div className="muted">{r.documento || '—'} · {r.telefone || '—'} · PIN {r.pin || '—'}</div>
                {(r.banco || r.pix) && <div className="muted">{r.banco ? `${r.banco} · Ag ${r.agencia || '—'} · Conta ${r.conta || '—'} (${r.tipoConta || '—'})` : ''} {r.pix ? `· PIX: ${r.pix}` : ''}</div>}
              </div>
              <button className="icon-btn" onClick={() => edit(r)}>✎</button>
              <button className="icon-btn" onClick={() => remove(r.id)}><Trash2 size={16} /></button>
            </div>
          );
        })}
        {representantes.length === 0 && <p className="hint">Nenhum representante cadastrado ainda.</p>}
      </div>
    </div>
  );
}

function GerentesAdmin({ gerentes, stores, updateGerentes }) {
  const empty = { id: null, name: '', storeId: '', pin: '', telefone: '', email: '' };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const save = () => {
    if (!form.name.trim() || !form.storeId || !form.pin) return;
    if (editingId) updateGerentes(current => current.map(g => g.id === editingId ? { ...form, id: editingId } : g));
    else updateGerentes(current => [...current, { ...form, id: uid() }]);
    setForm(empty); setEditingId(null);
  };
  const edit = (g) => { setForm({ ...empty, ...g }); setEditingId(g.id); };
  const remove = (id) => updateGerentes(current => current.filter(g => g.id !== id));
  const pendentes = gerentes.filter(g => g.status === 'pendente');
  const aprovar = async (g) => {
    try { await updateGerentes(current => current.map(x => x.id === g.id ? { ...x, status: 'ativo' } : x)); }
    catch (e) { window.alert('Não foi possível aprovar agora. Tente novamente.'); }
  };
  const recusar = async (g) => {
    if (!window.confirm(`Recusar e apagar o cadastro de ${g.name}?`)) return;
    try { await updateGerentes(current => current.filter(x => x.id !== g.id)); } catch (e) { window.alert('Não foi possível apagar agora. Tente novamente.'); }
  };
  return (
    <div>
      {pendentes.length > 0 && (
        <div className="admin-form" style={{ marginBottom: 16 }}>
          <strong>Cadastros aguardando aprovação ({pendentes.length})</strong>
          {pendentes.map(g => (
            <div key={g.id} className="admin-list-item" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="admin-list-info" style={{ minWidth: 160 }}>
                <div>{g.name}</div>
                <div className="muted">{stores.find(s => s.id === g.storeId)?.name || '—'}{g.createdAt ? ` · ${new Date(g.createdAt).toLocaleDateString('pt-BR')}` : ''}</div>
              </div>
              <button className="btn-primary small" onClick={() => aprovar(g)}>Aprovar</button>
              <button className="btn-secondary small" onClick={() => recusar(g)}>Recusar</button>
            </div>
          ))}
        </div>
      )}
      <div className="admin-form">
        <p className="hint">O gerente acompanha o desempenho de uma loja específica: faturamento, orçamentos/pedidos e o ranking de vendedores dela. O telefone é usado para receber o aviso automático por WhatsApp quando um pedido é confirmado (caso a loja não tenha representante cadastrado). O e-mail aparece como opção no botão "Enviar por e-mail" de cada pedido dessa loja.</p>
        <label>Nome do gerente
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Ana Paula" />
        </label>
        <label>Loja
          <select value={form.storeId} onChange={e => setForm({ ...form, storeId: e.target.value })}>
            <option value="">Selecione a loja</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Telefone (WhatsApp)
          <input value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} placeholder="(00) 00000-0000" />
        </label>
        <label>E-mail
          <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="gerente@loja.com.br" />
        </label>
        <label>PIN de acesso
          <input value={form.pin} onChange={e => setForm({ ...form, pin: e.target.value })} placeholder="Ex: 1234" maxLength={6} />
        </label>
        <div className="admin-form-actions">
          <button className="btn-primary" onClick={save}>{editingId ? 'Salvar alterações' : 'Adicionar gerente'}</button>
          {editingId && <button className="btn-secondary" onClick={() => { setForm(empty); setEditingId(null); }}>Cancelar</button>}
        </div>
      </div>
      <div className="admin-list">
        {gerentes.filter(g => g.status !== 'pendente').map(g => (
          <div key={g.id} className="admin-list-item">
            <div className="admin-list-info"><div>{g.name}</div><div className="muted">{stores.find(s => s.id === g.storeId)?.name || '—'} · PIN {g.pin} · {g.telefone || 'sem telefone'}</div></div>
            <button className="icon-btn" onClick={() => edit(g)}>✎</button>
            <button className="icon-btn" onClick={() => remove(g.id)}><Trash2 size={16} /></button>
          </div>
        ))}
        {gerentes.filter(g => g.status !== 'pendente').length === 0 && <p className="hint">Nenhum gerente cadastrado ainda.</p>}
      </div>
    </div>
  );
}

function currentMonthStr() { return new Date().toISOString().slice(0, 7); }

function getMeta(metas, storeId, vendorId, mes) {
  const vendorMeta = metas.find(m => m.storeId === storeId && m.vendorId === vendorId && m.mes === mes);
  if (vendorMeta) return vendorMeta;
  return metas.find(m => m.storeId === storeId && !m.vendorId && m.mes === mes) || null;
}

function GoalProgress({ label, current, goal }) {
  if (!goal) return null;
  const pct = Math.min(100, Math.round((current / goal.valor) * 100));
  return (
    <div className="goal-progress">
      <div className="goal-progress-label"><span>{label} — meta de {currency(goal.valor)}</span><span>{pct}%</span></div>
      <div className="goal-progress-bar"><div className="goal-progress-fill" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function MetasAdmin({ metas, stores, vendors, updateMetas }) {
  const empty = { id: null, storeId: '', vendorId: '', mes: currentMonthStr(), valor: '' };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const storeVendorsForForm = form.storeId ? vendors.filter(v => v.storeId === form.storeId && v.status !== 'pendente') : [];

  const save = () => {
    if (!form.storeId || !form.mes || !form.valor) return;
    const payload = { ...form, vendorId: form.vendorId || null, valor: Number(form.valor) || 0 };
    if (editingId) updateMetas(current => current.map(m => m.id === editingId ? { ...payload, id: editingId } : m));
    else updateMetas(current => [...current, { ...payload, id: uid() }]);
    setForm(empty); setEditingId(null);
  };
  const edit = (m) => { setForm({ ...empty, ...m, vendorId: m.vendorId || '', valor: String(m.valor) }); setEditingId(m.id); };
  const remove = (id) => updateMetas(current => current.filter(m => m.id !== id));

  return (
    <div>
      <div className="admin-form">
        <p className="hint">Cadastre uma meta mensal para a loja inteira (deixe "Vendedor" em branco) ou para um vendedor específico. O progresso aparece automaticamente para o gerente e o representante daquela loja.</p>
        <label>Loja
          <select value={form.storeId} onChange={e => setForm({ ...form, storeId: e.target.value, vendorId: '' })}>
            <option value="">Selecione a loja</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Vendedor (opcional — deixe em branco para meta da loja inteira)
          <select value={form.vendorId} onChange={e => setForm({ ...form, vendorId: e.target.value })} disabled={!form.storeId}>
            <option value="">Loja inteira</option>
            {storeVendorsForForm.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        <label>Mês
          <input type="month" value={form.mes} onChange={e => setForm({ ...form, mes: e.target.value })} />
        </label>
        <label>Valor da meta (R$)
          <input type="number" step="0.01" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} placeholder="Ex: 50000" />
        </label>
        <div className="admin-form-actions">
          <button className="btn-primary" onClick={save}>{editingId ? 'Salvar alterações' : 'Adicionar meta'}</button>
          {editingId && <button className="btn-secondary" onClick={() => { setForm(empty); setEditingId(null); }}>Cancelar</button>}
        </div>
      </div>
      <div className="admin-list">
        {metas.map(m => (
          <div key={m.id} className="admin-list-item">
            <div className="admin-list-info">
              <div>{stores.find(s => s.id === m.storeId)?.name || '—'} {m.vendorId ? `· ${vendors.find(v => v.id === m.vendorId)?.name || '—'}` : '· Loja inteira'}</div>
              <div className="muted">{m.mes} · Meta: {currency(m.valor)}</div>
            </div>
            <button className="icon-btn" onClick={() => edit(m)}>✎</button>
            <button className="icon-btn" onClick={() => remove(m.id)}><Trash2 size={16} /></button>
          </div>
        ))}
        {metas.length === 0 && <p className="hint">Nenhuma meta cadastrada ainda.</p>}
      </div>
    </div>
  );
}

function OrdersListAdmin({ orders, stores, vendors, representantes, pdfLibReady, convertToPedido, deleteOrder, deleteOrders, onOpenOrder, branding, markCommissionPaid, fixedStatus }) {
  const [filterStore, setFilterStore] = useState('');
  const [filterVendor, setFilterVendor] = useState('');
  const [filterRepresentante, setFilterRepresentante] = useState('');
  const [period, setPeriod] = useState('todos');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [drill, setDrill] = useState(null); // null | { type: 'store'|'vendor', id, label }
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const vendorOptions = filterStore ? vendors.filter(v => v.storeId === filterStore) : vendors;
  const isPedidoTab = fixedStatus === 'pedido';

  const filtered = orders.filter(o => {
    if (o.status !== fixedStatus) return false;
    if (filterStore && o.storeId !== filterStore) return false;
    if (filterVendor && o.vendorId !== filterVendor) return false;
    if (filterRepresentante && o.representanteId !== filterRepresentante) return false;
    if (!isWithinPeriod(o.createdAt, period, customFrom, customTo)) return false;
    return true;
  });

  useEffect(() => { setDrill(null); }, [filterStore, filterVendor, filterRepresentante, period, customFrom, customTo]);

  let cards = [];
  if (isPedidoTab) {
    if (filterVendor) {
      const v = vendors.find(x => x.id === filterVendor);
      cards = [{ key: filterVendor, type: 'vendor', label: v?.name || '—', count: filtered.length, total: filtered.reduce((s, o) => s + (Number(o.total) || 0), 0) }];
    } else if (filterStore) {
      const s = stores.find(x => x.id === filterStore);
      cards = [{ key: filterStore, type: 'store', label: s?.name || '—', count: filtered.length, total: filtered.reduce((s2, o) => s2 + (Number(o.total) || 0), 0) }];
    } else {
      const byStore = {};
      filtered.forEach(o => {
        if (!byStore[o.storeId]) byStore[o.storeId] = { key: o.storeId, type: 'store', label: o.storeName, count: 0, total: 0 };
        byStore[o.storeId].count++;
        byStore[o.storeId].total += Number(o.total) || 0;
      });
      cards = Object.values(byStore).sort((a, b) => b.total - a.total);
    }
  }
  const drilledOrders = drill ? filtered.filter(o => drill.type === 'store' ? o.storeId === drill.id : o.vendorId === drill.id) : [];
  const listToShow = isPedidoTab ? (drill ? drilledOrders : []) : filtered;

  const totalValor = filtered.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const totalComissaoLoja = filtered.reduce((s, o) => s + (Number(o.commissionStoreValue) || 0), 0);
  const totalComissaoVendedor = filtered.reduce((s, o) => s + (Number(o.commissionVendorValue) || 0), 0);
  const totalComissaoVendedorPaga = filtered.filter(o => o.vendorCommissionPaid).reduce((s, o) => s + (Number(o.commissionVendorValue) || 0), 0);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const storeName = filterStore ? (stores.find(s => s.id === filterStore)?.name || '') : 'Todas as lojas';
    const vendorName = filterVendor ? (vendors.find(v => v.id === filterVendor)?.name || '') : 'Todos os vendedores';
    const repName = filterRepresentante ? (representantes.find(r => r.id === filterRepresentante)?.name || '') : 'Todos os representantes';
    let y = pdfHeader(doc, branding, isPedidoTab ? 'Relatório de pedidos e comissões' : 'Relatório de orçamentos', [
      `Loja: ${storeName} · Vendedor: ${vendorName} · Representante: ${repName}`,
      `Período: ${periodLabel(period, customFrom, customTo)}`,
    ]);
    const cols = isPedidoTab ? [
      { label: 'Data', width: 18 },
      { label: 'Cliente', width: 34, maxChars: 20 },
      { label: 'Vendedor', width: 30, maxChars: 18 },
      { label: 'Total', width: 24, align: 'right' },
      { label: 'C. loja', width: 24, align: 'right' },
      { label: 'C. vend.', width: 24, align: 'right' },
    ] : [
      { label: 'Data', width: 22 },
      { label: 'Cliente', width: 50, maxChars: 28 },
      { label: 'Vendedor', width: 44, maxChars: 26 },
      { label: 'Total', width: 34, align: 'right' },
    ];
    const rows = filtered.map(o => isPedidoTab ? [
      new Date(o.createdAt).toLocaleDateString('pt-BR'), o.cliente.nome, o.vendorName,
      currency(o.total), currency(o.commissionStoreValue), currency(o.commissionVendorValue),
    ] : [
      new Date(o.createdAt).toLocaleDateString('pt-BR'), o.cliente.nome, o.vendorName, currency(o.total),
    ]);
    const totalsRow = isPedidoTab
      ? ['', `${filtered.length} pedido(s)`, '', currency(totalValor), currency(totalComissaoLoja), currency(totalComissaoVendedor)]
      : ['', `${filtered.length} orçamento(s)`, '', currency(totalValor)];
    y = drawPdfTable(doc, 14, y, cols, rows, totalsRow, isPedidoTab ? 7.5 : 9);
    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div>
      <div className="admin-form">
        <label>Loja
          <select value={filterStore} onChange={e => { setFilterStore(e.target.value); setFilterVendor(''); }}>
            <option value="">Todas as lojas</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Vendedor
          <select value={filterVendor} onChange={e => setFilterVendor(e.target.value)}>
            <option value="">Todos os vendedores</option>
            {vendorOptions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        <label>Representante
          <select value={filterRepresentante} onChange={e => setFilterRepresentante(e.target.value)}>
            <option value="">Todos os representantes</option>
            {representantes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />
        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename={isPedidoTab ? 'relatorio-pedidos.pdf' : 'relatorio-orcamentos.pdf'} />
        <button className="btn-secondary" onClick={() => exportOrdersCSV(filtered, isPedidoTab ? 'pedidos.csv' : 'orcamentos.csv')}><FileText size={16} /> Exportar CSV (Excel)</button>
        {filtered.length > 0 && !bulkOpen && (
          <button className="btn-secondary" onClick={() => { setBulkOpen(true); setBulkText(''); }}><Trash2 size={16} /> Apagar todos os {isPedidoTab ? 'pedidos' : 'orçamentos'} do filtro ({filtered.length})</button>
        )}
        {bulkOpen && (
          <div className="admin-form" style={{ margin: '8px 0' }}>
            <p className="hint"><strong>Atenção:</strong> serão apagados {filtered.length} {isPedidoTab ? 'pedido(s)' : 'orçamento(s)'} — exatamente os que aparecem com os filtros atuais (loja, vendedor, representante e período). Essa ação não pode ser desfeita. Se quiser guardar uma cópia, exporte o CSV antes.</p>
            <label>Para confirmar, digite APAGAR
              <input value={bulkText} onChange={e => setBulkText(e.target.value)} placeholder="APAGAR" autoCapitalize="characters" />
            </label>
            <div className="admin-form-actions">
              <button className="btn-primary" disabled={bulkText.trim().toUpperCase() !== 'APAGAR' || bulkBusy} onClick={async () => {
                setBulkBusy(true);
                await deleteOrders(filtered.map(o => o.id));
                setBulkBusy(false); setBulkOpen(false); setBulkText('');
              }}>{bulkBusy ? 'Apagando…' : `Apagar ${filtered.length}`}</button>
              <button className="btn-secondary" disabled={bulkBusy} onClick={() => { setBulkOpen(false); setBulkText(''); }}>Cancelar</button>
            </div>
          </div>
        )}
      </div>

      <div className="stats-row">
        {isPedidoTab ? (
          <>
            <div className="stat-card"><div className="stat-label">Total vendido</div><div className="stat-value">{currency(totalValor)}</div></div>
            <div className="stat-card"><div className="stat-label">Comissão vendedores</div><div className="stat-value">{currency(totalComissaoVendedor)}</div></div>
            <div className="stat-card"><div className="stat-label">— já paga</div><div className="stat-value">{currency(totalComissaoVendedorPaga)}</div></div>
            <div className="stat-card"><div className="stat-label">Comissão lojas</div><div className="stat-value">{currency(totalComissaoLoja)}</div></div>
          </>
        ) : (
          <>
            <div className="stat-card"><div className="stat-label">Total em orçamento</div><div className="stat-value">{currency(totalValor)}</div></div>
            <div className="stat-card"><div className="stat-label">Quantidade</div><div className="stat-value">{filtered.length}</div></div>
          </>
        )}
      </div>

      {isPedidoTab && !drill && (
        <div className="report-cards">
          {cards.map(c => (
            <div key={c.key} className="report-card clickable" onClick={() => setDrill({ type: c.type, id: c.key, label: c.label })}>
              <div className="report-card-title">{c.label}</div>
              <div className="report-card-row"><span className="label">Pedidos</span><span>{c.count}</span></div>
              <div className="report-card-row"><span className="label">Faturamento</span><span>{currency(c.total)}</span></div>
            </div>
          ))}
          {cards.length === 0 && <p className="hint">Nenhum pedido encontrado para esse filtro.</p>}
        </div>
      )}

      {isPedidoTab && drill && (
        <div className="drill-header">
          <button className="icon-btn" onClick={() => setDrill(null)} title="Voltar"><ArrowLeft size={18} /></button>
          <h3 className="report-heading" style={{ margin: 0 }}>Pedidos — {drill.label}</h3>
        </div>
      )}

      {(!isPedidoTab || drill) && (
        <div className="admin-list">
          {listToShow.map(o => (
            <div key={o.id} className="order-row clickable" onClick={() => onOpenOrder(o)}>
              <div>
                <div><strong>{o.cliente.nome}</strong> — {o.vendorName} ({o.storeName}) <span className="muted">nº {o.numero || '—'}</span></div>
                <div className="muted">{new Date(o.createdAt).toLocaleString('pt-BR')}</div>
              </div>
              <div className="order-row-values">
                <span>{currency(o.total)}</span>
                <span className="muted">Loja: {currency(o.commissionStoreValue)}</span>
                <span className="muted">
                  Vend.: {currency(o.commissionVendorValue)}
                  {isPedidoTab && o.vendorCommissionPaid && <span className="paid-toggle paid" style={{ pointerEvents: 'none', marginLeft: 6 }}>Paga</span>}
                </span>
                {isPedidoTab && o.representanteId && (
                  <span className="muted">
                    Repr.: {currency(o.commissionRepresentanteValue)}
                    {o.representanteCommissionPaid && <span className="paid-toggle paid" style={{ pointerEvents: 'none', marginLeft: 6 }}>Paga</span>}
                  </span>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {!isPedidoTab && (
                    <button className="btn-secondary small" onClick={(e) => { e.stopPropagation(); const missing = getMissingFields(o); if (missing.length) { window.alert(`Preencha antes de gerar o pedido: ${missing.join(', ')}.`); return; } convertToPedido(o.id); }}><CheckCircle2 size={14} /> Converter</button>
                  )}
                  {isPedidoTab && (
                    <button className={o.vendorCommissionPaid ? 'btn-secondary small paid-btn active' : 'btn-secondary small paid-btn'} onClick={(e) => { e.stopPropagation(); markCommissionPaid(o.id, 'vendorCommissionPaid', !o.vendorCommissionPaid); }}>
                      {o.vendorCommissionPaid ? 'Comissão vend. paga' : 'Marcar com. vend. paga'}
                    </button>
                  )}
                  {isPedidoTab && o.representanteId && (
                    <button className={o.representanteCommissionPaid ? 'btn-secondary small paid-btn active' : 'btn-secondary small paid-btn'} onClick={(e) => { e.stopPropagation(); markCommissionPaid(o.id, 'representanteCommissionPaid', !o.representanteCommissionPaid); }}>
                      {o.representanteCommissionPaid ? 'Comissão repr. paga' : 'Marcar com. repr. paga'}
                    </button>
                  )}
                  <button className="btn-secondary small" onClick={(e) => { e.stopPropagation(); if (window.confirm(`Apagar este ${isPedidoTab ? 'pedido' : 'orçamento'} de ${o.cliente.nome}? Essa ação não pode ser desfeita.`)) deleteOrder(o.id); }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
          {listToShow.length === 0 && <p className="hint">Nenhum registro encontrado para esse filtro.</p>}
        </div>
      )}
    </div>
  );
}

function PerformanceReport({ orders, stores, vendors, representantes, pdfLibReady, branding }) {
  const [filterStore, setFilterStore] = useState('');
  const [filterVendor, setFilterVendor] = useState('');
  const [filterRepresentante, setFilterRepresentante] = useState('');
  const [period, setPeriod] = useState('todos');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const vendorOptions = filterStore ? vendors.filter(v => v.storeId === filterStore) : vendors;
  const repStoreIds = filterRepresentante ? stores.filter(s => s.representanteId === filterRepresentante).map(s => s.id) : null;

  const filteredOrders = orders.filter(o => {
    if (filterStore && o.storeId !== filterStore) return false;
    if (filterVendor && o.vendorId !== filterVendor) return false;
    if (filterRepresentante && o.representanteId !== filterRepresentante) return false;
    if (!isWithinPeriod(o.createdAt, period, customFrom, customTo)) return false;
    return true;
  });

  const vendorsToShow = filterVendor
    ? vendors.filter(v => v.id === filterVendor)
    : (filterStore ? vendorOptions : (repStoreIds ? vendors.filter(v => repStoreIds.includes(v.storeId)) : vendors));

  const porVendedor = vendorsToShow.map(v => {
    const os = filteredOrders.filter(o => o.vendorId === v.id);
    const pedidos = os.filter(o => o.status === 'pedido');
    const orcamentosValue = os.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const pedidosValue = pedidos.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const comissao = pedidos.reduce((s, o) => s + (Number(o.commissionVendorValue) || 0), 0);
    const taxaConversao = os.length ? (pedidos.length / os.length) * 100 : 0;
    const storeName = stores.find(s => s.id === v.storeId)?.name || '—';
    return { id: v.id, name: v.name, storeName, orcCount: os.length, orcValue: orcamentosValue, pedCount: pedidos.length, pedValue: pedidosValue, taxaConversao, comissao };
  }).filter(v => v.orcCount > 0 || v.pedCount > 0);
  const totVendOrc = porVendedor.reduce((s, v) => s + v.orcCount, 0);
  const totVendOrcValue = porVendedor.reduce((s, v) => s + v.orcValue, 0);
  const totVendPed = porVendedor.reduce((s, v) => s + v.pedCount, 0);
  const totVendPedValue = porVendedor.reduce((s, v) => s + v.pedValue, 0);
  const totVendComissao = porVendedor.reduce((s, v) => s + v.comissao, 0);

  const representantesToShow = filterRepresentante ? representantes.filter(r => r.id === filterRepresentante) : (filterStore ? representantes.filter(r => r.id === stores.find(s => s.id === filterStore)?.representanteId) : representantes);
  const porRepresentante = representantesToShow.map(r => {
    const lojasDoRep = stores.filter(s => s.representanteId === r.id);
    const lojaIds = lojasDoRep.map(s => s.id);
    const os = filteredOrders.filter(o => lojaIds.includes(o.storeId));
    const pedidos = os.filter(o => o.status === 'pedido');
    const pedidosValue = pedidos.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const comissao = pedidos.reduce((sum, o) => sum + (Number(o.commissionRepresentanteValue) || 0), 0);
    const storeNames = lojasDoRep.map(s => s.name).join(', ') || '—';
    return { id: r.id, name: r.name, storeName: storeNames, pedCount: pedidos.length, pedValue: pedidosValue, comissao };
  }).filter(r => r.pedCount > 0);
  const totRepPed = porRepresentante.reduce((s, r) => s + r.pedCount, 0);
  const totRepPedValue = porRepresentante.reduce((s, r) => s + r.pedValue, 0);
  const totRepComissao = porRepresentante.reduce((s, r) => s + r.comissao, 0);

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const storeName = filterStore ? (stores.find(s => s.id === filterStore)?.name || '') : 'Todas as lojas';
    const vendorName = filterVendor ? (vendors.find(v => v.id === filterVendor)?.name || '') : 'Todos os vendedores';
    let y = pdfHeader(doc, branding, 'Relatório de desempenho', [
      `Loja: ${storeName} · Vendedor: ${vendorName}`,
      `Período: ${periodLabel(period, customFrom, customTo)}`,
    ]);

    const sectionTitle = (text) => { doc.setFont(undefined, 'bold'); doc.setFontSize(11); doc.text(text, 14, y); y += 9; doc.setFont(undefined, 'normal'); };

    sectionTitle('Por vendedor');
    const colsVendedor = [
      { label: 'Vendedor', width: 34, maxChars: 20 },
      { label: 'Loja', width: 30, maxChars: 18 },
      { label: 'Orçam.', width: 18, align: 'right' },
      { label: 'Pedidos', width: 18, align: 'right' },
      { label: 'Conv.', width: 16, align: 'right' },
      { label: 'Comissão', width: 24, align: 'right' },
    ];
    const rowsVendedor = porVendedor.map(v => [v.name, v.storeName, v.orcCount, v.pedCount, `${v.taxaConversao.toFixed(0)}%`, currency(v.comissao)]);
    const totalsVendedor = ['Total', '', totVendOrc, totVendPed, '', currency(totVendComissao)];
    y = drawPdfTable(doc, 14, y, colsVendedor, rowsVendedor, totalsVendedor, 7.5);

    y += 10;
    if (y > 240) { doc.addPage(); y = 20; }
    sectionTitle('Por representante');
    const colsRep = [
      { label: 'Representante', width: 40, maxChars: 24 },
      { label: 'Loja', width: 48, maxChars: 28 },
      { label: 'Pedidos', width: 24, align: 'right' },
      { label: 'Comissão', width: 28, align: 'right' },
    ];
    const rowsRep = porRepresentante.map(r => [r.name, r.storeName, r.pedCount, currency(r.comissao)]);
    const totalsRep = ['Total', '', totRepPed, currency(totRepComissao)];
    y = drawPdfTable(doc, 14, y, colsRep, rowsRep, totalsRep, 8);

    pdfFooterStamp(doc, branding);
    return doc;
  };

  return (
    <div>
      <div className="admin-form">
        <label>Loja
          <select value={filterStore} onChange={e => { setFilterStore(e.target.value); setFilterVendor(''); }}>
            <option value="">Todas as lojas</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Vendedor
          <select value={filterVendor} onChange={e => setFilterVendor(e.target.value)}>
            <option value="">Todos os vendedores</option>
            {vendorOptions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        <label>Representante
          <select value={filterRepresentante} onChange={e => setFilterRepresentante(e.target.value)}>
            <option value="">Todos os representantes</option>
            {(filterStore ? representantes.filter(r => r.id === stores.find(s => s.id === filterStore)?.representanteId) : representantes).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <PeriodFilter {...{ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }} />
        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename="relatorio-desempenho.pdf" />
      </div>

      <h3 className="report-heading">Por vendedor</h3>
      <div className="report-cards">
        {porVendedor.map(v => (
          <div key={v.id} className="report-card">
            <div className="report-card-title">{v.name} <span className="muted">— {v.storeName}</span></div>
            <div className="report-card-row"><span className="label">Orçamentos</span><span>{v.orcCount} · {currency(v.orcValue)}</span></div>
            <div className="report-card-row"><span className="label">Pedidos</span><span>{v.pedCount} · {currency(v.pedValue)}</span></div>
            <div className="report-card-row"><span className="label">Tx. conversão</span><span>{v.taxaConversao.toFixed(0)}%</span></div>
            <div className="report-card-row"><span className="label">Comissão</span><span>{currency(v.comissao)}</span></div>
          </div>
        ))}
        {porVendedor.length > 0 && (
          <div className="report-card footer">
            <div className="report-card-row"><span className="label">Total orçamentos</span><span>{totVendOrc} · {currency(totVendOrcValue)}</span></div>
            <div className="report-card-row"><span className="label">Total pedidos</span><span>{totVendPed} · {currency(totVendPedValue)}</span></div>
            <div className="report-card-row"><span className="label">Comissão total</span><span>{currency(totVendComissao)}</span></div>
          </div>
        )}
        {porVendedor.length === 0 && <p className="hint">Nenhum vendedor encontrado para esse filtro.</p>}
      </div>

      <h3 className="report-heading">Por representante</h3>
      <div className="report-cards">
        {porRepresentante.map(r => (
          <div key={r.id} className="report-card">
            <div className="report-card-title">{r.name} <span className="muted">— {r.storeName}</span></div>
            <div className="report-card-row"><span className="label">Pedidos</span><span>{r.pedCount} · {currency(r.pedValue)}</span></div>
            <div className="report-card-row"><span className="label">Comissão</span><span>{currency(r.comissao)}</span></div>
          </div>
        ))}
        {porRepresentante.length > 0 && (
          <div className="report-card footer">
            <div className="report-card-row"><span className="label">Total pedidos</span><span>{totRepPed} · {currency(totRepPedValue)}</span></div>
            <div className="report-card-row"><span className="label">Comissão total</span><span>{currency(totRepComissao)}</span></div>
          </div>
        )}
        {porRepresentante.length === 0 && <p className="hint">Nenhum representante encontrado para esse filtro.</p>}
      </div>
    </div>
  );
}

function exportGenericCSV(headers, rows, filename) {
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ProductsReport({ products, pdfLibReady, branding }) {
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState('todos');
  const [filterAcabamento, setFilterAcabamento] = useState('');
  const [filterCor, setFilterCor] = useState('');
  const [onlyNoPhoto, setOnlyNoPhoto] = useState(false);

  const norm = (v) => (v || '').trim().toUpperCase();
  const catMap = new Map();
  products.forEach(p => { const c = (p.category || '').trim(); if (c && !catMap.has(norm(c))) catMap.set(norm(c), c); });
  const categories = [...catMap.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const acabamentos = [...new Set(products.map(p => (p.acabamento || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const cores = [...new Set(products.map(p => (p.cor || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const filtered = products.filter(p => {
    if (search && !(p.name || '').toLowerCase().includes(search.toLowerCase())) return false;
    if (filterCategory && norm(p.category) !== norm(filterCategory)) return false;
    if (filterStatus === 'ativos' && p.active === false) return false;
    if (filterStatus === 'inativos' && p.active !== false) return false;
    if (filterAcabamento && (p.acabamento || '').trim() !== filterAcabamento) return false;
    if (filterCor && (p.cor || '').trim() !== filterCor) return false;
    if (onlyNoPhoto && p.photo) return false;
    return true;
  }).sort((a, b) => (a.category || '').trim().localeCompare((b.category || '').trim(), 'pt-BR') || (a.name || '').localeCompare(b.name || '', 'pt-BR'));

  const activeCount = filtered.filter(p => p.active !== false).length;
  // Sem filtro de categoria: agrupa por tipo de produto (Cimentício, Pedras Naturais, Cubas...)
  const groups = [];
  if (filterCategory) {
    groups.push({ title: '', items: filtered });
  } else {
    const gm = new Map();
    filtered.forEach(p => {
      const c = (p.category || '').trim() || 'Sem categoria';
      const k = c.toUpperCase();
      if (!gm.has(k)) gm.set(k, { title: c, items: [] });
      gm.get(k).items.push(p);
    });
    groups.push(...gm.values());
  }
  const acabCor = (p) => [p.acabamento, p.cor].filter(Boolean).join(' / ');

  const filterSummary = [
    filterCategory ? `Categoria: ${filterCategory}` : 'Todas as categorias',
    filterStatus === 'ativos' ? 'Somente ativos' : filterStatus === 'inativos' ? 'Somente inativos' : 'Ativos e inativos',
    filterAcabamento ? `Acabamento: ${filterAcabamento}` : '',
    filterCor ? `Cor: ${filterCor}` : '',
    onlyNoPhoto ? 'Somente sem foto' : '',
    search ? `Busca: "${search}"` : '',
  ].filter(Boolean).join(' · ');

  const buildDoc = () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const y = pdfHeader(doc, branding, 'Relatório de produtos cadastrados', [filterSummary, `${filtered.length} produto(s) listado(s)`]);
    const cols = [
      { label: 'Produto', width: 58, maxChars: 36 },
      { label: 'Categoria', width: 30, maxChars: 18 },
      { label: 'Tamanho', width: 22, maxChars: 12 },
      { label: 'Acab. / Cor', width: 30, maxChars: 18 },
      { label: 'Situação', width: 16 },
      { label: 'Preço', width: 32, align: 'right' },
    ];
    let yy = y;
    groups.forEach((g, gi) => {
      if (g.title) {
        if (yy > 245) { doc.addPage(); yy = 20; }
        doc.setFont(undefined, 'bold'); doc.setFontSize(11); doc.setTextColor(20, 19, 17);
        doc.text(`${g.title.toUpperCase()} (${g.items.length})`, 14, yy);
        doc.setFont(undefined, 'normal'); doc.setTextColor(0, 0, 0);
        yy += 8;
      }
      const rows = g.items.map(p => [p.name, p.category, p.tamanho || '', acabCor(p), p.active === false ? 'Inativo' : 'Ativo', `${currency(p.price)} / ${unitShort(productUnit(p))}`]);
      yy = drawPdfTable(doc, 14, yy, cols, rows, null, 7.5) + 6;
    });
    if (yy > 270) { doc.addPage(); yy = 20; }
    doc.setFont(undefined, 'bold'); doc.setFontSize(10);
    doc.text(`Total: ${filtered.length} produto(s)`, 14, yy);
    doc.setFont(undefined, 'normal');
    pdfFooterStamp(doc, branding);
    return doc;
  };

  const exportCsv = () => {
    const headers = ['Produto', 'Categoria', 'Tamanho', 'Acabamento', 'Cor', 'Peso(kg)', 'QtdEmbalagem', 'QtdCaixa', 'Preco', 'Unidade', 'Situacao', 'Foto'];
    const rows = filtered.map(p => [p.name, p.category, p.tamanho || '', p.acabamento || '', p.cor || '', p.peso || '', p.qtdEmbalagem || '', p.caixaNaoSeAplica ? 'Não se aplica' : (p.qtdCaixa || ''), Number(p.price) || 0, unitShort(productUnit(p)), p.active === false ? 'Inativo' : 'Ativo', p.photo ? 'Sim' : 'Não']);
    exportGenericCSV(headers, rows, 'produtos-cadastrados.csv');
  };

  return (
    <div>
      <div className="admin-form">
        <label>Buscar por nome
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Ex: tijolinho" />
        </label>
        <label>Categoria
          <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>Situação
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="todos">Ativos e inativos</option>
            <option value="ativos">Somente ativos</option>
            <option value="inativos">Somente inativos</option>
          </select>
        </label>
        {acabamentos.length > 0 && (
          <label>Acabamento
            <select value={filterAcabamento} onChange={e => setFilterAcabamento(e.target.value)}>
              <option value="">Todos</option>
              {acabamentos.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        )}
        {cores.length > 0 && (
          <label>Cor
            <select value={filterCor} onChange={e => setFilterCor(e.target.value)}>
              <option value="">Todas</option>
              {cores.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        )}
        <label className="checkbox-row">
          <input type="checkbox" checked={onlyNoPhoto} onChange={e => setOnlyNoPhoto(e.target.checked)} />
          Mostrar só produtos sem foto
        </label>
        <ReportPdfButtons pdfLibReady={pdfLibReady} buildDoc={buildDoc} filename="produtos-cadastrados.pdf" />
        <button className="btn-secondary" onClick={exportCsv} disabled={filtered.length === 0}>Exportar planilha (CSV)</button>
      </div>

      <h3 className="report-heading">{filtered.length} produto(s) · {activeCount} ativo(s)</h3>
      <div className="report-cards">
        {groups.map(g => (
          <React.Fragment key={g.title || 'todos'}>
            {g.title && <h3 className="report-heading" style={{ marginTop: 14 }}>{g.title.toUpperCase()} <span className="muted">({g.items.length})</span></h3>}
            {g.items.map(p => (
              <div key={p.id} className="report-card">
                <div className="report-card-title">{p.name} {p.active === false && <span className="muted">(inativo)</span>}</div>
                <div className="report-card-row"><span className="label">Categoria</span><span>{p.category || '—'}</span></div>
                {productSpecsLine(p) && <div className="report-card-row"><span className="label">Detalhes</span><span>{productSpecsLine(p)}</span></div>}
                <div className="report-card-row"><span className="label">Preço</span><span>{currency(p.price)} / {unitShort(productUnit(p))}</span></div>
                {!p.photo && <div className="report-card-row"><span className="label">Foto</span><span>sem foto</span></div>}
              </div>
            ))}
          </React.Fragment>
        ))}
        {filtered.length === 0 && <p className="hint">Nenhum produto encontrado para esse filtro.</p>}
      </div>
    </div>
  );
}

function RelatoriosAdmin({ orders, stores, vendors, representantes, products, pdfLibReady, branding }) {
  const [view, setView] = useState('desempenho');
  return (
    <div>
      <div className="tabs" style={{ marginBottom: 12 }}>
        <button className={view === 'desempenho' ? 'tab active' : 'tab'} onClick={() => setView('desempenho')}><BarChart3 size={14} /> Desempenho</button>
        <button className={view === 'produtos' ? 'tab active' : 'tab'} onClick={() => setView('produtos')}><Package size={14} /> Produtos cadastrados</button>
      </div>
      {view === 'desempenho'
        ? <PerformanceReport orders={orders} stores={stores} vendors={vendors} representantes={representantes} pdfLibReady={pdfLibReady} branding={branding} />
        : <ProductsReport products={products} pdfLibReady={pdfLibReady} branding={branding} />}
    </div>
  );
}

function ConfigAdmin({ adminPin, updateAdminPin, branding, updateBranding }) {
  const [pin, setPin] = useState(adminPin);
  const [form, setForm] = useState(branding);
  const [logoError, setLogoError] = useState('');
  const [logoPdfError, setLogoPdfError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);
  const fileInputPdfRef = useRef(null);

  const onLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    try {
      const { dataUrl, width, height } = await resizeLogo(file);
      setForm(f => ({ ...f, logo: dataUrl, logoW: width, logoH: height }));
    } catch (err) {
      console.error(err);
      setLogoError('Não foi possível carregar essa imagem. Tente outro arquivo (JPG ou PNG).');
    }
    e.target.value = '';
  };

  const onLogoPdf = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoPdfError('');
    try {
      const { dataUrl, width, height } = await resizeLogo(file);
      setForm(f => ({ ...f, logoPdf: dataUrl, logoPdfW: width, logoPdfH: height }));
    } catch (err) {
      console.error(err);
      setLogoPdfError('Não foi possível carregar essa imagem. Tente outro arquivo (JPG ou PNG).');
    }
    e.target.value = '';
  };

  const save = async () => {
    setSaving(true); setSaveError('');
    const ok = await updateBranding(form);
    setSaving(false);
    if (!ok) setSaveError('Não foi possível salvar agora — verifique sua conexão e tente de novo. Se persistir, tente uma logo com menos detalhes/tamanho de arquivo menor.');
  };

  return (
    <div>
      <div className="admin-form">
        <label>PIN de administrador
          <input value={pin} onChange={e => setPin(e.target.value)} maxLength={8} />
        </label>
        <button className="btn-primary" onClick={() => updateAdminPin(pin)}>Salvar PIN</button>
        <p className="hint">Este PIN dá acesso à área de administração (produtos, lojas, vendedores, representantes e comissões). A segurança aqui é simples, sem criptografia — guarde-o com os administradores de confiança.</p>
      </div>
      <div className="admin-form">
        <div className="form-subsection" style={{ borderTop: 'none', paddingTop: 0 }}>Identidade visual</div>
        <p className="hint">Use duas versões da logo: uma clara/colorida para a tela de login, e outra escura (preta) para os PDFs — assim ela aparece bem tanto no fundo do login quanto no papel branco dos relatórios.</p>
        <label>Nome da empresa (aparece abaixo da logo nos PDFs)
          <input value={form.companyName} onChange={e => setForm({ ...form, companyName: e.target.value })} placeholder="Ex: TSX Prime Revestimentos" />
        </label>

        <div className="form-subsection">Logo da tela de login</div>
        <button type="button" className="file-label" onClick={() => fileInputRef.current && fileInputRef.current.click()}>
          <ImagePlus size={16} /> {form.logo ? 'Trocar logomarca do login' : 'Adicionar logomarca do login'}
        </button>
        <input ref={fileInputRef} type="file" accept="image/*" onChange={onLogo} style={{ display: 'none' }} />
        {logoError && <div className="error">{logoError}</div>}
        {form.logo && <img className="preview-thumb" src={form.logo} alt="" style={{ background: '#2A2A27', objectFit: 'contain' }} />}

        <div className="form-subsection">Logo dos PDFs e relatórios (use uma versão escura/preta)</div>
        <button type="button" className="file-label" onClick={() => fileInputPdfRef.current && fileInputPdfRef.current.click()}>
          <ImagePlus size={16} /> {form.logoPdf ? 'Trocar logomarca dos PDFs' : 'Adicionar logomarca dos PDFs'}
        </button>
        <input ref={fileInputPdfRef} type="file" accept="image/*" onChange={onLogoPdf} style={{ display: 'none' }} />
        {logoPdfError && <div className="error">{logoPdfError}</div>}
        {form.logoPdf && <img className="preview-thumb" src={form.logoPdf} alt="" style={{ background: '#f4f2ee', objectFit: 'contain' }} />}
        {!form.logoPdf && form.logo && <p className="hint">Sem logo específica dos PDFs cadastrada ainda — por enquanto, os PDFs usam a mesma logo do login (pode não aparecer bem se ela for clara).</p>}

        <label>Texto de rodapé padrão dos PDFs
          <textarea rows={2} value={form.footerText} onChange={e => setForm({ ...form, footerText: e.target.value })} placeholder="Ex: Razão Social LTDA · CNPJ 00.000.000/0001-00 · (00) 00000-0000 · contato@empresa.com.br" />
        </label>
        {saveError && <div className="error">{saveError}</div>}
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Salvando…' : 'Salvar identidade visual'}</button>
      </div>
      <div className="admin-form">
        <div className="form-subsection" style={{ borderTop: 'none', paddingTop: 0 }}>Contato da empresa para notificações</div>
        <p className="hint">Sempre que um vendedor confirmar um pedido, além do representante/gerente da loja, o WhatsApp abre também endereçado a este número (se preenchido). O e-mail é usado no botão "Enviar por e-mail" da tela de cada pedido.</p>
        <label>WhatsApp da empresa
          <input value={form.companyPhone} onChange={e => setForm({ ...form, companyPhone: e.target.value })} placeholder="(00) 00000-0000" />
        </label>
        <label>E-mail da empresa
          <input type="email" value={form.companyEmail} onChange={e => setForm({ ...form, companyEmail: e.target.value })} placeholder="contato@empresa.com.br" />
        </label>
        {saveError && <div className="error">{saveError}</div>}
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Salvando…' : 'Salvar contato da empresa'}</button>
      </div>
    </div>
  );
}

const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600&family=Inter:wght@400;500;600&display=swap');

:root {
  --bg: #EDEBE5;
  --surface: #FFFFFF;
  --ink: #1B1A18;
  --ink-soft: #6F6D65;
  --line: #D9D6CD;
  --clay: #2A2A27;
  --clay-dark: #000000;
  --teal: #57554C;
  --teal-dark: #3B3A34;
}
* { box-sizing: border-box; }
html, body { overflow-x: clip; max-width: 100vw; }
.app-root { font-family: 'Inter', sans-serif; color: var(--ink); background: var(--bg); min-height: 100vh; overflow-x: clip; max-width: 100vw; }
h1, h2 { font-family: 'Fraunces', serif; margin: 0; letter-spacing: -0.01em; }
.screen-center { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; background: #1B1A18; }
.login-card { background: #1B1A18; border: 1px solid #33322E; border-radius: 4px; padding: 36px 32px; width: 100%; max-width: 380px; }
.login-card .login-header h1 { color: #F5F3EE; }
.login-card .login-header p { color: #9A9789; }
.login-card .form-stack label { color: #B5B2A5; }
.login-card input, .login-card select, .login-card textarea { background: #2A2A27; border-color: #46453F; color: #F5F3EE; }
.login-card .hint { color: #8B8879; }
.install-banner { background: #2A2A27; border: 1px solid #46453F; border-radius: 4px; padding: 10px 12px; margin: 0 0 14px; display: flex; flex-direction: column; gap: 8px; color: #F5F3EE; font-size: 13px; }
.install-banner-text { display: flex; flex-direction: column; gap: 3px; line-height: 1.35; }
.install-banner-text span { color: #B5B2A5; }
.install-banner-actions { display: flex; gap: 8px; }
.login-card .install-banner .btn-secondary { background: transparent; color: #B5B2A5; border-color: #46453F; }
.login-header { text-align: left; margin-bottom: 24px; }
.tile-mark { display: grid; grid-template-columns: repeat(2, 14px); grid-template-rows: repeat(2, 14px); gap: 3px; margin-bottom: 16px; }
.login-logo { max-width: 260px; max-height: 130px; width: 100%; object-fit: contain; object-position: left; margin-bottom: 20px; }
.tile-mark span { background: var(--clay); }
.tile-mark span:nth-child(2), .tile-mark span:nth-child(3) { background: var(--ink-soft); }
.login-header h1 { font-size: 24px; font-weight: 600; line-height: 1.2; }
.login-header p { margin: 6px 0 0; color: var(--ink-soft); font-size: 14px; }
.tabs { display: flex; gap: 4px; margin-bottom: 20px; border-bottom: 1px solid var(--line); }
.tabs.wrap { flex-wrap: wrap; padding: 0 16px; background: var(--surface); border-bottom: 1px solid var(--line); }
.tabs.login-tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; border-bottom: none; margin-bottom: 24px; }
.tabs.login-tabs .tab { flex-direction: column; align-items: center; gap: 5px; padding: 12px 4px; border: 1px solid #46453F; border-radius: 4px; color: #B5B2A5; }
.tabs.login-tabs .tab span { font-size: 10px; font-weight: 500; letter-spacing: 0.01em; }
.tabs.login-tabs .tab.active { background: #F5F3EE; color: #1B1A18; border-color: #F5F3EE; }
.login-card .btn-primary { background: #F5F3EE; color: #1B1A18; }
.tab { flex: none; background: none; border: none; padding: 10px 14px; font-size: 13px; font-weight: 500; color: var(--ink-soft); cursor: pointer; border-bottom: 2px solid transparent; display: flex; align-items: center; gap: 6px; }
.tab.active { color: var(--ink); border-bottom-color: var(--clay); }
.form-stack { display: flex; flex-direction: column; gap: 14px; }
.form-stack.pad { padding: 16px; }
.form-stack label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--ink-soft); }
input, select, textarea { font-family: inherit; font-size: 14px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 3px; background: var(--surface); color: var(--ink); }
input:focus, select:focus, textarea:focus { outline: 2px solid var(--clay); outline-offset: 1px; }
.input-lg { padding: 16px 14px; font-size: 16px; }
.btn-primary { background: var(--clay); color: #fff; border: none; padding: 12px 16px; border-radius: 3px; font-size: 14px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; }
.btn-primary:hover { background: var(--clay-dark); }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-secondary { background: var(--surface); color: var(--ink); border: 1px solid var(--line); padding: 12px 16px; border-radius: 3px; font-size: 14px; font-weight: 500; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; }
.btn-secondary.small { padding: 6px 10px; font-size: 12px; }
.btn-primary.small { padding: 6px 12px; font-size: 12px; }
.btn-whatsapp { background: var(--teal); color: #fff; border: none; padding: 12px 16px; border-radius: 3px; font-size: 14px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; }
.btn-whatsapp:hover { background: var(--teal-dark); }
.error { color: var(--clay-dark); font-size: 13px; }
.hint { color: var(--ink-soft); font-size: 12px; line-height: 1.5; }
.screen { max-width: 720px; margin: 0 auto; min-height: 100vh; background: var(--bg); padding-bottom: 32px; }
.topbar-left { display: flex; gap: 8px; }
.topbar { display: flex; align-items: center; justify-content: space-between; padding: 16px; background: var(--surface); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 5; gap: 8px; }
.topbar > div:first-child { min-width: 0; overflow: hidden; }
.topbar-title { font-family: 'Fraunces', serif; font-size: 17px; font-weight: 600; letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.topbar-sub { font-size: 12px; color: var(--ink-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.topbar-actions { flex-shrink: 0; }
.topbar-actions { display: flex; gap: 8px; align-items: center; }
.icon-btn { background: none; border: 1px solid var(--line); width: 34px; height: 34px; border-radius: 3px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--ink); }
.icon-btn:disabled { opacity: 0.5; cursor: default; }
.icon-btn.active { background: var(--ink); color: #fff; border-color: var(--ink); }
.spin { animation: spin-anim 1s linear infinite; }
@keyframes spin-anim { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.cart-btn { position: relative; background: var(--ink); color: #fff; border: none; width: 34px; height: 34px; border-radius: 3px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.badge { position: absolute; top: -6px; right: -6px; background: var(--teal); color: #fff; font-size: 10px; font-weight: 700; min-width: 16px; height: 16px; border-radius: 8px; display: flex; align-items: center; justify-content: center; padding: 0 3px; }
.search-row { display: flex; align-items: center; gap: 8px; margin: 16px; padding: 10px 12px; background: var(--surface); border: 1px solid var(--line); border-radius: 3px; color: var(--ink-soft); }
.search-row input { border: none; flex: 1; padding: 0; }
.search-row input:focus { outline: none; }
.chip-row { display: flex; gap: 8px; padding: 0 16px 8px; overflow-x: auto; }
.chip { flex: none; background: var(--surface); border: 1px solid var(--line); padding: 6px 12px; border-radius: 20px; font-size: 12px; cursor: pointer; color: var(--ink-soft); white-space: nowrap; }
.chip.active { background: var(--ink); color: #fff; border-color: var(--ink); }
.product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; padding: 0 16px 90px; align-items: start; }
.product-card { background: var(--surface); border: 1px solid var(--line); border-radius: 4px; overflow: hidden; position: relative; display: flex; flex-direction: column; }
.product-photo { aspect-ratio: 1; background: var(--bg); display: flex; align-items: center; justify-content: center; overflow: hidden; position: relative; }
.product-photo img { width: 100%; height: 100%; object-fit: cover; }
.photo-placeholder { color: var(--ink-soft); }
.product-info { padding: 10px 12px; position: relative; }
.product-name { font-size: 13px; font-weight: 600; line-height: 1.3; min-height: 2.6em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.product-category { font-size: 11px; color: var(--ink-soft); margin: 2px 0 2px; }
.product-specs { font-size: 10px; color: var(--ink-soft); margin: 0 0 6px; min-height: 1.2em; }
.product-price { font-size: 14px; font-weight: 600; color: var(--clay-dark); padding-right: 38px; }
.add-btn { position: absolute; bottom: 6px; right: 10px; background: #2E7D32; color: #fff; border: none; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,0.25); transition: transform 0.15s ease; }
.add-btn:active { transform: scale(0.92); }
.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 60px 24px; color: var(--ink-soft); gap: 10px; text-align: center; }
.floating-cart { position: fixed; bottom: 16px; left: 16px; right: 16px; max-width: 688px; margin: 0 auto; background: var(--ink); color: #fff; padding: 14px 18px; border-radius: 4px; display: flex; justify-content: space-between; align-items: center; font-size: 14px; cursor: pointer; }
.cart-list { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.cart-item { display: flex; align-items: flex-start; gap: 10px; background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 10px; }
.cart-item-photo { width: 44px; height: 44px; border-radius: 3px; overflow: hidden; background: var(--bg); display: flex; align-items: center; justify-content: center; flex: none; color: var(--ink-soft); }
.cart-item-photo img { width: 100%; height: 100%; object-fit: cover; }
.cart-item-info { flex: 1; }
.cart-item-name { font-size: 13px; font-weight: 600; }
.cart-item-price { font-size: 12px; color: var(--ink-soft); }
.disc-tag { color: var(--clay-dark); font-weight: 600; margin-left: 4px; }
.disc-row { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 11px; color: var(--ink-soft); }
.disc-input { width: 52px; padding: 4px 6px; font-size: 12px; }
.qty-control { display: flex; align-items: center; gap: 6px; }
.qty-control button { width: 26px; height: 26px; border: 1px solid var(--line); background: var(--surface); border-radius: 3px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.qty-control span { min-width: 18px; text-align: center; font-size: 13px; font-weight: 600; cursor: pointer; }
.cart-summary { padding: 16px; border-top: 1px solid var(--line); background: var(--surface); display: flex; flex-direction: column; gap: 12px; }
.cart-total-row { display: flex; justify-content: space-between; align-items: center; font-size: 15px; padding: 8px 0; }
.cart-total-row.muted-row { font-size: 13px; color: var(--ink-soft); padding: 0; }
.printable { background: var(--surface); margin: 16px; padding: 24px; border: 1px solid var(--line); border-radius: 4px; }
.printable .muted { color: var(--ink-soft); font-size: 13px; margin: 4px 0 0; }
.divider { height: 1px; background: var(--line); margin: 16px 0; }
.order-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.order-table th { text-align: left; color: var(--ink-soft); font-weight: 500; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
.order-table td { padding: 8px 0; border-bottom: 1px solid var(--line); }
.order-table tr.spec-row td { padding: 0 0 8px; border-bottom: 1px solid var(--line); font-size: 11px; color: var(--ink-soft); }
.order-total { text-align: right; font-size: 16px; font-weight: 700; margin: 16px 0; color: var(--clay-dark); }
.status-badge { display: inline-block; font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 20px; margin-top: 4px; }
.status-badge.status-orcamento { background: var(--bg); color: var(--ink-soft); border: 1px solid var(--line); }
.status-badge.status-pedido { background: var(--ink); color: #fff; }
.admin-body { padding: 16px; }
.admin-list.pad { padding: 0; }
.admin-form { background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 16px; display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }
.admin-form label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--ink-soft); }
.admin-form-actions { display: flex; gap: 10px; }
.checkbox-row { display: flex !important; flex-direction: row !important; align-items: center; gap: 8px; font-size: 13px; color: var(--ink); }
.checkbox-row input { width: auto; }
.form-subsection { font-size: 12px; font-weight: 600; color: var(--ink); border-top: 1px solid var(--line); padding-top: 10px; margin-top: 4px; }
.file-label { display: flex; align-items: center; gap: 8px; border: 1px dashed var(--line); background: var(--surface); color: var(--ink); padding: 10px 12px; border-radius: 3px; cursor: pointer; font-size: 13px; font-family: inherit; width: fit-content; }
.preview-thumb { width: 64px; height: 64px; object-fit: cover; border-radius: 3px; border: 1px solid var(--line); }
.admin-list { display: flex; flex-direction: column; gap: 8px; }
.admin-list-item { display: flex; align-items: center; gap: 10px; background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 10px 12px; }
.admin-list-photo { width: 36px; height: 36px; border-radius: 3px; overflow: hidden; background: var(--bg); display: flex; align-items: center; justify-content: center; flex: none; color: var(--ink-soft); }
.admin-list-photo img { width: 100%; height: 100%; object-fit: cover; }
.admin-list-info { flex: 1; font-size: 13px; }
.muted { color: var(--ink-soft); font-size: 12px; }
.stats-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 16px; }
.stat-card { background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 14px; }
.stat-label { font-size: 11px; color: var(--ink-soft); }
.stat-value { font-size: 18px; font-weight: 700; margin-top: 4px; }
.stat-value.green, .green { color: #2E7D32; }
.stat-card.total-footer { font-size: 13px; }
.order-row { display: flex; justify-content: space-between; align-items: flex-start; background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 10px 12px; font-size: 13px; gap: 10px; margin-bottom: 8px; }
.order-row.clickable { cursor: pointer; }
.order-row.clickable:hover { border-color: var(--ink-soft); }
.report-card.clickable { cursor: pointer; }
.report-card.clickable:hover { border-color: var(--ink-soft); }
.drill-header { display: flex; align-items: center; gap: 10px; margin: 4px 0 12px; }
.order-row-values { text-align: right; display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
.report-heading { font-family: 'Fraunces', serif; font-size: 15px; margin: 20px 0 10px; }
.report-table-wrap { overflow-x: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 4px; }
.report-cards { display: flex; flex-direction: column; gap: 8px; }
.report-card { background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 12px 14px; font-size: 13px; }
.report-card.footer { background: var(--bg); }
.report-card.selected { border-color: var(--ink); border-width: 2px; }
.goal-progress { margin: 8px 0; }
.goal-progress-label { display: flex; justify-content: space-between; font-size: 11px; color: var(--ink-soft); margin-bottom: 4px; }
.goal-progress-bar { background: var(--line); height: 8px; border-radius: 4px; overflow: hidden; }
.goal-progress-fill { background: var(--clay); height: 100%; border-radius: 4px; }
.paid-toggle { border: 1px solid var(--line); background: var(--surface); border-radius: 3px; font-size: 10px; padding: 2px 6px; color: var(--ink-soft); display: inline-block; }
.paid-toggle.paid { background: var(--ink); color: #fff; border-color: var(--ink); }
.paid-toggle.a-receber { background: #E8F5E9; color: #2E7D32; border-color: #A5D6A7; font-weight: 600; }
.notif-wrap { position: relative; }
.notif-badge { position: absolute; top: -2px; right: -2px; background: #D32F2F; color: #fff; font-size: 10px; font-weight: 700; min-width: 16px; height: 16px; border-radius: 8px; display: flex; align-items: center; justify-content: center; padding: 0 3px; }
.notif-panel { position: absolute; top: 40px; right: 0; width: 280px; max-height: 360px; overflow-y: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,0.18); z-index: 50; padding: 8px; }
.notif-panel-title { font-weight: 600; font-size: 13px; padding: 4px 6px 8px; border-bottom: 1px solid var(--line); margin-bottom: 6px; }
.notif-item { padding: 8px 6px; border-radius: 4px; cursor: pointer; font-size: 12px; }
.notif-item:hover { background: var(--bg); }
.notif-item + .notif-item { border-top: 1px solid var(--line); }
.menu-panel { width: 220px; padding: 6px; }
.menu-item { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; background: none; border: none; padding: 10px 8px; font-size: 13px; color: var(--ink); cursor: pointer; border-radius: 4px; }
.menu-item:hover { background: var(--bg); }
.menu-item + .menu-item { border-top: 1px solid var(--line); }
.paid-btn.active { background: var(--ink); color: #fff; border-color: var(--ink); }
.report-card-title { font-weight: 600; margin-bottom: 6px; }
.report-card-row { display: flex; justify-content: space-between; padding: 3px 0; gap: 10px; }
.report-card-row .label { color: var(--ink-soft); }
.report-table { width: 100%; border-collapse: collapse; font-size: 12px; white-space: nowrap; }
.report-table th { text-align: left; color: var(--ink-soft); font-weight: 500; padding: 10px 12px; border-bottom: 1px solid var(--line); background: var(--bg); }
.report-table td { padding: 10px 12px; border-bottom: 1px solid var(--line); }
.report-table tfoot td { font-weight: 600; background: var(--bg); border-top: 2px solid var(--line); border-bottom: none; }
.period-filter { background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 12px; }
.ranking-box { background: var(--surface); border: 1px solid var(--line); border-radius: 4px; padding: 14px; margin-top: 4px; }
.ranking-row { display: flex; justify-content: space-between; font-size: 13px; padding: 6px 0; border-bottom: 1px solid var(--line); }
.ranking-row:last-child { border-bottom: none; }
.pdf-actions { display: flex; flex-direction: column; gap: 8px; }
.edit-banner { background: #FBEFD9; border-bottom: 1px solid var(--line); padding: 10px 16px; font-size: 13px; color: var(--ink); }
.edit-banner button { background: none; border: none; text-decoration: underline; color: var(--ink); font-size: 13px; cursor: pointer; padding: 0; }
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 24px; }
.modal-card { background: var(--surface); border-radius: 6px; padding: 24px; width: 100%; max-width: 320px; display: flex; flex-direction: column; gap: 12px; }
.modal-title { font-family: 'Fraunces', serif; font-size: 16px; font-weight: 600; }
.modal-sub { font-size: 13px; color: var(--ink-soft); }
.modal-qty-input { font-size: 22px; text-align: center; padding: 14px; }
.modal-actions { display: flex; gap: 10px; }
.modal-actions .btn-secondary, .modal-actions .btn-primary { flex: 1; }
@media print {
  .no-print { display: none !important; }
  .app-root { background: #fff; }
}
`;
