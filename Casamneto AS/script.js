// Galeria de fotos: as imagens ficam no Supabase, então todos veem as mesmas fotos.
const BUCKET = "fotos";
const MINHAS = "minhasFotos"; // ids enviados por este navegador (para mostrar o botão Excluir)
let supa, fotos = [], pastaAtual = "todas", fotoAberta = null;

const $ = (id) => document.getElementById(id);

// ---------- Banco de dados e armazenamento (Supabase) ----------
function conectar() {
  if (!window.supabase || !window.supabase.createClient) throw new Error("biblioteca");
  const ok = window.SUPABASE_URL && window.SUPABASE_KEY &&
    !window.SUPABASE_URL.startsWith("COLE_") && !window.SUPABASE_KEY.startsWith("COLE_");
  if (!ok) throw new Error("config");
  supa = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY);
}
async function listar() {
  const { data, error } = await supa.from("fotos").select("*").order("data", { ascending: false });
  if (error) throw error;
  return data;
}
async function salvar(blob, autor, nome) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ext = ({ "image/png": "png", "image/webp": "webp", "image/gif": "gif" })[blob.type] || "jpg";
  const caminho = (slug(autor) || "anonimo") + "/" + id + "." + ext;

  const up = await supa.storage.from(BUCKET).upload(caminho, blob, { contentType: blob.type || "image/jpeg" });
  if (up.error) throw up.error;
  const url = supa.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;

  const ins = await supa.from("fotos").insert({ id, autor, nome, caminho, url, data: Date.now() });
  if (ins.error) {
    await supa.storage.from(BUCKET).remove([caminho]);
    throw ins.error;
  }
  guardarMinha(id);
}
async function apagar(foto) {
  await supa.storage.from(BUCKET).remove([foto.caminho]);
  const { error } = await supa.from("fotos").delete().eq("id", foto.id);
  if (error) throw error;
}

// ---------- Utilidades ----------
function aviso(texto) {
  const el = $("aviso");
  el.textContent = "";
  if (texto) {
    const d = document.createElement("div");
    d.className = "msg";
    d.textContent = texto;
    el.appendChild(d);
  }
}
function reduzir(arquivo) {
  return new Promise((resolve) => {
    const img = new Image();
    const u = URL.createObjectURL(arquivo);
    img.onload = () => {
      const max = 2000, esc = Math.min(1, max / Math.max(img.width, img.height));
      if (esc === 1 && arquivo.size < 1.5e6) { URL.revokeObjectURL(u); return resolve(arquivo); }
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * esc);
      c.height = Math.round(img.height * esc);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { URL.revokeObjectURL(u); resolve(b || arquivo); }, "image/jpeg", 0.86);
    };
    img.onerror = () => { URL.revokeObjectURL(u); resolve(arquivo); };
    img.src = u;
  });
}
const chave = (nome) => nome.trim().toLowerCase();
const slug = (nome) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function minhasIds() {
  try { return JSON.parse(localStorage.getItem(MINHAS) || "[]"); } catch (e) { return []; }
}
function guardarMinha(id) {
  try { localStorage.setItem(MINHAS, JSON.stringify([...minhasIds(), id])); } catch (e) {}
}
const ehMinha = (f) => minhasIds().includes(f.id);

// ---------- Interface ----------
function render() {
  // Pastas agrupadas por autor
  const grupos = {};
  fotos.forEach((f) => {
    const k = chave(f.autor);
    (grupos[k] = grupos[k] || { nome: f.autor, qtd: 0 }).qtd++;
  });
  if (pastaAtual !== "todas" && !grupos[pastaAtual]) pastaAtual = "todas";

  const pastas = $("pastas");
  pastas.textContent = "";
  const addPasta = (icone, nome, qtd, k) => {
    const b = document.createElement("button");
    b.className = "pasta" + (pastaAtual === k ? " ativa" : "");
    b.innerHTML = '<span>' + icone + '</span><span class="nome"></span><span class="qtd"></span>';
    b.querySelector(".nome").textContent = nome;
    b.querySelector(".qtd").textContent = qtd;
    b.onclick = () => { pastaAtual = k; render(); };
    pastas.appendChild(b);
  };
  addPasta("🤍", "Todas as fotos", fotos.length, "todas");
  Object.keys(grupos).sort().forEach((k) => addPasta("💙", grupos[k].nome, grupos[k].qtd, k));

  // Sugestões de nomes no campo "Seu nome"
  const dl = $("nomes");
  dl.textContent = "";
  Object.values(grupos).forEach((g) => {
    const o = document.createElement("option");
    o.value = g.nome;
    dl.appendChild(o);
  });

  // Filtro e ordenação
  const q = $("busca").value.toLowerCase().trim();
  const lista = fotos
    .filter((f) => (pastaAtual === "todas" || chave(f.autor) === pastaAtual) && (!q || f.nome.toLowerCase().includes(q)))
    .sort((a, b) => ($("ordem").value === "antigas" ? a.data - b.data : b.data - a.data));

  $("tituloPasta").textContent = pastaAtual === "todas" ? "Todas as fotos" : "Pasta de " + grupos[pastaAtual].nome;
  $("contagem").textContent = lista.length + (lista.length === 1 ? " foto" : " fotos");

  const grade = $("grade");
  grade.textContent = "";
  if (!lista.length) {
    const v = document.createElement("div");
    v.className = "vazio";
    v.textContent = "Nenhuma foto aqui ainda. Digite seu nome e clique em “Adicionar fotos” para criar a sua pasta.";
    grade.appendChild(v);
    return;
  }
  lista.forEach((f) => {
    const card = document.createElement("div");
    card.className = "foto";
    const img = document.createElement("img");
    img.src = f.url; img.alt = f.nome; img.loading = "lazy";
    const leg = document.createElement("div");
    leg.className = "leg";
    leg.textContent = f.nome + " · " + f.autor;
    card.append(img, leg);
    card.onclick = () => abrir(f);
    grade.appendChild(card);
  });
}

function abrir(f) {
  fotoAberta = f;
  $("lbImg").src = f.url;
  $("lbInfo").textContent = f.nome + " — " + f.autor + " — " + new Date(Number(f.data)).toLocaleDateString("pt-BR");
  $("lbExcluir").hidden = !ehMinha(f);
  $("lbExcluir").textContent = "Excluir";
  $("lightbox").classList.add("aberto");
}
function fechar() { $("lightbox").classList.remove("aberto"); fotoAberta = null; }

async function atualizar() {
  try { fotos = await listar(); render(); }
  catch (err) { aviso("Não foi possível carregar as fotos. Verifique a conexão e a configuração."); }
}

// ---------- Eventos ----------
$("btnAdd").onclick = () => {
  if (!$("autor").value.trim()) { aviso("Digite seu nome para criar a sua pasta."); $("autor").focus(); return; }
  aviso("");
  $("arquivos").click();
};

$("arquivos").onchange = async (e) => {
  const autor = $("autor").value.trim();
  const arqs = [...e.target.files];
  e.target.value = "";
  if (!arqs.length) return;
  $("btnAdd").disabled = true;
  let ok = 0;
  for (let i = 0; i < arqs.length; i++) {
    aviso("Enviando " + (i + 1) + " de " + arqs.length + "…");
    try {
      const blob = await reduzir(arqs[i]);
      await salvar(blob, autor, arqs[i].name.replace(/\.[^.]+$/, ""));
      ok++;
    } catch (err) { /* segue para a próxima */ }
  }
  $("btnAdd").disabled = false;
  aviso(ok === arqs.length ? "" : ok + " de " + arqs.length + " fotos enviadas. Algumas falharam, tente de novo.");
  pastaAtual = chave(autor);
  await atualizar();
};

$("busca").oninput = render;
$("ordem").onchange = render;
$("lbFechar").onclick = fechar;
$("lightbox").onclick = (e) => { if (e.target.id === "lightbox") fechar(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
// ao voltar para a aba, busca as fotos novas de outras pessoas
document.addEventListener("visibilitychange", () => { if (!document.hidden && supa) atualizar(); });

let confirmando = false;
$("lbExcluir").onclick = async () => {
  if (!fotoAberta) return;
  if (!confirmando) {
    confirmando = true;
    $("lbExcluir").textContent = "Clique de novo para confirmar";
    setTimeout(() => { confirmando = false; $("lbExcluir").textContent = "Excluir"; }, 3000);
    return;
  }
  confirmando = false;
  try {
    await apagar(fotoAberta);
    fechar();
    await atualizar();
  } catch (err) {
    aviso("Não foi possível excluir a foto.");
  }
};

// ---------- Modo escuro ----------
function temaAtual() {
  const forcado = document.documentElement.getAttribute("data-theme");
  if (forcado) return forcado;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function atualizarBotaoTema() {
  const escuro = temaAtual() === "dark";
  $("btnTema").textContent = escuro ? "☀️" : "🌙";
  $("btnTema").title = escuro ? "Mudar para modo claro" : "Mudar para modo escuro";
}
$("btnTema").onclick = () => {
  const novo = temaAtual() === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", novo);
  try { localStorage.setItem("tema", novo); } catch (e) {}
  atualizarBotaoTema();
};
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", atualizarBotaoTema);
atualizarBotaoTema();

// ---------- Início ----------
(async () => {
  try {
    conectar();
  } catch (err) {
    if (err.message === "biblioteca") {
      aviso("A biblioteca do Supabase não carregou. Verifique a internet ou se algum bloqueador está impedindo, e recarregue (Ctrl+F5).");
    } else if (err.message === "config") {
      aviso("O config.js publicado ainda está sem a URL e a chave. Envie o config.js atualizado para a Netlify e recarregue (Ctrl+F5).");
    } else {
      aviso("Erro ao conectar com o Supabase: " + err.message);
    }
    return;
  }
  await atualizar();
})();