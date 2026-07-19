import { h, setChildren, toast, modal, fmtNum } from "../util.js";
import { searchItems, itemCodeFromUrl } from "../rakuten.js";
import { addRequest, loadRequests } from "../data.js";
import { activeAccount } from "../store.js";

let lastKeyword = "";
let lastResults = null;

export async function renderProducts(container, rerender) {
  const account = activeAccount();

  const input = h("input", { type: "search", placeholder: "キーワード or 商品URLで楽天を検索", value: lastKeyword });
  const searchBtn = h("button", { class: "btn primary", onclick: doSearch }, "検索");
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") doSearch(); });
  const resultsEl = h("div", {});

  async function doSearch() {
    const kw = input.value.trim();
    if (!kw) return;
    lastKeyword = kw;
    searchBtn.disabled = true;
    setChildren(resultsEl, h("div", { class: "spinner" }, "検索中…"));
    try {
      const isUrl = /^https?:\/\//.test(kw);
      const itemCode = isUrl ? itemCodeFromUrl(kw) : null;
      if (isUrl && !itemCode) {
        // 商品が特定できないURL（短縮リンク等）はURLのままClaudeに照合を依頼できる
        setChildren(resultsEl, urlFallback(kw, "このURLからは商品を特定できませんでした（item.rakuten.co.jp形式のURLなら特定できます）"));
        return;
      }
      const items = await searchItems(kw, itemCode ? { itemCode } : {});
      if (isUrl && items.length === 0) {
        setChildren(resultsEl, urlFallback(kw, "楽天APIでこの商品が見つかりませんでした"));
        return;
      }
      items.sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
      lastResults = items;
      drawResults(items);
    } catch (err) {
      setChildren(resultsEl, h("div", { class: "notice danger" }, err.message));
    } finally {
      searchBtn.disabled = false;
    }
  }

  function urlFallback(url, message) {
    return h("div", { class: "card" },
      h("div", { class: "notice warning", style: "margin-top:0;" }, message),
      h("p", { style: "font-size:12px;color:var(--text-3);word-break:break-all;margin:0 0 10px;" }, url),
      h("button", { class: "btn primary full", onclick: async (e) => {
        e.target.disabled = true;
        try {
          await addRequest(account, {
            type: "product",
            text: "商品URL指定。Claude側で楽天APIと照合して商品情報を確定すること",
            product: { name: "（URL指定・未照合）", url, itemUrl: url },
          });
          toast("URLのまま依頼を登録しました。次回の投稿作成時にClaudeが照合します");
          rerender();
        } catch (err) {
          toast(err.message, true);
          e.target.disabled = false;
        }
      }}, "このURLのまま投稿案を依頼する"),
    );
  }

  function drawResults(items) {
    setChildren(resultsEl, 
      h("div", { class: "section-label" }, `${items.length}件・料率が高い順`),
      items.map((p) => productCard(p)),
    );
  }

  function productCard(p) {
    return h("div", { class: "card" },
      h("div", { style: "display:flex;gap:12px;" },
        p.images[0]
          ? h("img", { class: "product-card-img", src: p.images[0], loading: "lazy", alt: "" })
          : h("div", { class: "product-card-img" }),
        h("div", { style: "flex:1;min-width:0;" },
          h("p", { style: "margin:0 0 4px;font-size:13px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;" }, p.name),
          h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;" },
            p.rate != null ? h("span", { class: `pill ${p.rate >= 5 ? "success" : ""}` }, `料率 ${p.rate}%`) : null,
            h("span", { class: "pill" }, `画像 ${p.images.length}枚`),
            h("span", { class: "pill" }, `${fmtNum(p.price)}円`),
            p.reviewCount > 0 ? h("span", { class: "pill" }, `★${p.reviewAvg} (${fmtNum(p.reviewCount)})`) : null,
          ),
        ),
      ),
      h("div", { class: "btn-row" },
        h("button", { class: "btn primary", style: "flex:2;", onclick: () => openProductRequest(p) }, "この商品で投稿案を依頼"),
        h("button", { class: "btn", onclick: () => window.open(p.itemUrl, "_blank") }, "商品ページ"),
      ),
    );
  }

  function openProductRequest(p) {
    const note = h("textarea", { style: "min-height:70px;", placeholder: "補足があれば（例: 体験談っぽく。夕方スロット希望）" });
    let busy = false;
    const m = modal(h("div", {},
      h("h2", {}, "投稿案を依頼"),
      h("p", { style: "font-size:13px;color:var(--text-2);" }, p.name),
      h("label", { class: "field" }, h("span", {}, "Claudeへの指示（任意）"), note),
      h("div", { class: "btn-row" },
        h("button", { class: "btn primary", onclick: async (e) => {
          if (busy) return;
          busy = true;
          e.target.disabled = true;
          try {
            await addRequest(activeAccount(), {
              type: "product",
              text: note.value.trim(),
              product: { name: p.name, price: p.price, rate: p.rate, shop: p.shop, url: p.url, itemUrl: p.itemUrl, image: p.images[0] || "" },
            });
            toast("依頼を登録しました。次回の投稿作成時に反映されます");
            m.close();
            rerender();
          } catch (err) {
            toast(err.message, true);
            busy = false;
            e.target.disabled = false;
          }
        }}, "依頼を送る"),
      ),
    ));
  }

  // --- スクショ・指示から依頼 ---
  const fileInput = h("input", { type: "file", accept: "image/*", multiple: true, style: "display:none;" });
  const uploadBox = h("div", { class: "upload-box", onclick: () => fileInput.click() },
    "📷 バズ商品のスクショを選択（複数可）");
  const picked = h("div", { class: "img-strip" });
  let pickedDataUrls = [];
  fileInput.addEventListener("change", async () => {
    for (const file of fileInput.files) {
      const dataUrl = await resizeImage(file, 1280, 0.85);
      pickedDataUrls.push(dataUrl);
      picked.append(h("img", { src: dataUrl, alt: "選択画像" }));
    }
    fileInput.value = "";
  });
  const freeText = h("textarea", { style: "min-height:70px;", placeholder: "指示・メモ（例: この商品Threadsでバズってた。体験談っぽく書けそう）" });
  const sendBtn = h("button", { class: "btn primary full", onclick: async () => {
    const text = freeText.value.trim();
    if (!text && pickedDataUrls.length === 0) {
      toast("スクショか指示のどちらかを入れてください", true);
      return;
    }
    sendBtn.disabled = true;
    try {
      await addRequest(account, {
        type: pickedDataUrls.length > 0 ? "screenshot" : "text",
        text,
        imageDataUrls: pickedDataUrls,
      });
      toast("依頼を登録しました。次回の投稿作成時に反映されます");
      pickedDataUrls = [];
      picked.replaceChildren();
      freeText.value = "";
      rerender();
    } catch (err) {
      toast(err.message, true);
    } finally {
      sendBtn.disabled = false;
    }
  }}, "リクエストを送る");

  // --- リクエスト一覧 ---
  const reqListEl = h("div", { class: "card" }, h("div", { class: "spinner" }, "読み込み中…"));
  loadRequests(account).then(({ items }) => {
    const list = [...items].reverse().slice(0, 20);
    setChildren(reqListEl, 
      list.length === 0
        ? h("div", { class: "empty" }, "リクエストはまだありません")
        : list.map((r) =>
            h("div", { class: "row" },
              h("span", { style: "font-size:15px;" }, r.type === "screenshot" ? "🖼" : r.type === "product" ? "🛍" : r.type === "alternative" ? "♻️" : "💬"),
              h("div", { style: "flex:1;min-width:0;" },
                h("div", { class: "row-text" }, r.text || r.product?.name || "（指示なし）"),
                h("div", { style: "font-size:11px;color:var(--text-3);" }, r.created_at),
              ),
              r.status === "open"
                ? h("span", { class: "pill warning" }, "受付済み")
                : h("span", { class: "pill success" }, "処理済み"),
            ),
          ),
    );
  }).catch((err) => {
    setChildren(reqListEl, h("div", { class: "notice danger" }, err.message));
  });

  setChildren(container, 
    h("h2", {}, "商品"),
    h("div", { style: "display:flex;gap:8px;margin-bottom:10px;" }, input, searchBtn),
    resultsEl,
    h("h3", {}, "スクショ・指示から依頼"),
    h("div", { class: "card" },
      uploadBox, fileInput, picked,
      h("div", { style: "margin-top:10px;" }, freeText),
      h("div", { style: "margin-top:10px;" }, sendBtn),
      h("div", { class: "notice info" }, "リクエストは次回のデイリー運用時にClaudeが読み込み、投稿案にして承認タブに届きます"),
    ),
    h("h3", {}, "リクエスト一覧"),
    reqListEl,
  );

  if (lastResults) drawResults(lastResults);
}

function resizeImage(file, maxSize, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
