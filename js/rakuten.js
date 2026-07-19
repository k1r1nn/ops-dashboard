import { getSettings } from "./store.js";

const API = "https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260701";

export async function searchItems(keyword, { sort = "standard", hits = 15 } = {}) {
  const { rakuten, demo } = getSettings();
  if (demo) return demoItems(keyword);
  if (!rakuten.appId || !rakuten.accessKey) {
    throw new Error("楽天APIのアプリID・アクセスキーが未設定です。設定画面で入力してください");
  }
  const params = new URLSearchParams({
    applicationId: rakuten.appId,
    keyword,
    hits: String(hits),
    sort,
    formatVersion: "2",
  });
  if (rakuten.affiliateId) params.set("affiliateId", rakuten.affiliateId);
  const res = await fetch(`${API}?${params}`, { headers: { accessKey: rakuten.accessKey } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) {
    throw new Error(
      "楽天APIにIP制限がかかっています。webservice.rakuten.co.jp のアプリ設定でIP制限を解除するとスマホからも検索できます",
    );
  }
  if (!res.ok || data.error) {
    throw new Error(`楽天API エラー (${res.status}): ${data.error_description || data.error || ""}`);
  }
  const raw = data.items || data.Items || [];
  return raw.map((item) => {
    if (item.Item) item = item.Item;
    const images = (item.mediumImageUrls || []).map((img) =>
      (typeof img === "string" ? img : img.imageUrl || "").replace("_ex=128x128", "_ex=600x600"),
    );
    return {
      name: item.itemName,
      price: item.itemPrice,
      rate: item.affiliateRate ?? null,
      reviewAvg: item.reviewAverage ?? 0,
      reviewCount: item.reviewCount ?? 0,
      shop: item.shopName || "",
      url: item.affiliateUrl || item.itemUrl,
      itemUrl: item.itemUrl,
      images,
    };
  });
}

function demoItems(keyword) {
  return [
    {
      name: `【デモ】${keyword} サンプル商品A ファン付き 冷感シート`,
      price: 9880, rate: 8, reviewAvg: 4.6, reviewCount: 10234,
      shop: "デモショップ", url: "https://example.com/a", itemUrl: "https://example.com/a", images: [],
    },
    {
      name: `【デモ】${keyword} サンプル商品B クリップ式 静音`,
      price: 2980, rate: 4, reviewAvg: 4.2, reviewCount: 856,
      shop: "デモストア", url: "https://example.com/b", itemUrl: "https://example.com/b", images: [],
    },
  ];
}
