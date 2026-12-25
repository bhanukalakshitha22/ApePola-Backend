import { ConflictException, Injectable } from '@nestjs/common';
import { DeliveryMethod as M } from '../../delivery/enums/delivery-method.enum.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { cents, money } from '../../products/services/prices.js';
import { UsersService } from '../../users/services/users.service.js';
import { SuborderStatus as S } from '../enums/orders.enums.js';
import type { FullOrder, Parcel } from '../repository/orders.repository.js';
import { OrderViewsService } from './order-views.service.js';
import { colomboTime } from './order-steps.service.js';

type Lang = 'en' | 'si' | 'ta';
const words = {
  en: { invoice: 'Invoice', slip: 'Packing slip', order: 'Order', date: 'Date', paid: 'Paid', to: 'Deliver to', from: 'From', buyer: 'Gift from', item: 'Product', qty: 'Quantity', price: 'Price', total: 'Total', products: 'Products', delivery: 'Delivery', discount: 'Discount', cancelled: 'Cancelled', refund: 'To give back', pickup: 'Pickup', note: 'Note', noBill: 'This is a gift. Do not put a bill or prices in the parcel.' },
  si: { invoice: 'ඉන්වොයිසිය', slip: 'ඇසුරුම් පත්‍රිකාව', order: 'ඇණවුම', date: 'දිනය', paid: 'ගෙවූ දිනය', to: 'භාර දිය යුත්තේ', from: 'එවන්නේ', buyer: 'තෑග්ග එවන්නේ', item: 'භාණ්ඩය', qty: 'ප්‍රමාණය', price: 'මිල', total: 'එකතුව', products: 'භාණ්ඩ', delivery: 'බෙදාහැරීම', discount: 'වට්ටම', cancelled: 'අවලංගුයි', refund: 'ආපසු දෙන මුදල', pickup: 'රැගෙන යාම', note: 'සටහන', noBill: 'මෙය තෑග්ගකි. පාර්සලයට බිල්පතක් හෝ මිල ගණන් දමන්න එපා.' },
  ta: { invoice: 'விலைப்பட்டியல்', slip: 'பொதிச் சீட்டு', order: 'ஆர்டர்', date: 'தேதி', paid: 'செலுத்திய தேதி', to: 'பெறுநர்', from: 'அனுப்புநர்', buyer: 'பரிசு அனுப்பியவர்', item: 'பொருள்', qty: 'அளவு', price: 'விலை', total: 'மொத்தம்', products: 'பொருட்கள்', delivery: 'விநியோகம்', discount: 'தள்ளுபடி', cancelled: 'ரத்து செய்யப்பட்டது', refund: 'திருப்பித் தரும் தொகை', pickup: 'நேரில் பெறுதல்', note: 'குறிப்பு', noBill: 'இது ஒரு பரிசு. பொதியில் பில் அல்லது விலைகளை வைக்க வேண்டாம்.' },
};
/** Names and notes come from people, so they must never become part of the page's code. */
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rs = (v: string | number) => `Rs. ${Number(v).toLocaleString('en-LK', { minimumFractionDigits: 2 })}`;

/** Pages to print or save as PDF. The browser does that, because it draws Sinhala and Tamil letters correctly. */
@Injectable()
export class OrderDocumentsService {
  constructor(private readonly views: OrderViewsService, private readonly geo: GeoService, private readonly users: UsersService) {}

  /** For the buyer, never for the receiver of a gift (ORD-06, CHK-10). */
  async invoice(o: FullOrder, language?: Lang) {
    if (!o.paidAt) throw new ConflictException({ code: 'NOT_PAID_YET', message: 'The invoice is ready after payment.' });
    const buyer = (await this.users.find(o.userId))!;
    const lang = language ?? buyer.language;
    const w = words[lang];
    const { shops } = await this.views.names(o.parcels);
    const refund = o.parcels.reduce((n, p) => n + cents(p.refundDue ?? 0), 0);
    const row = (a: string, b: string) => `<tr><td colspan="3">${a}</td><td>${b}</td></tr>`;
    return this.page(lang, `${w.invoice} ${o.number}`, `
      <p>${w.date}: ${colomboTime(o.createdAt)}<br>${w.paid}: ${colomboTime(o.paidAt)}<br>${esc(buyer.name)}</p>${await this.address(o, w)}
      ${o.parcels.map((p) => `<h2>${esc(p.number)} · ${esc(shops.get(p.storeId)!.name)}${p.status === S.Cancelled ? ` (${w.cancelled})` : ''}</h2>${this.items(p, lang, true)}`).join('')}
      <table class="sum">${row(w.products, rs(o.productsTotal))}${row(w.delivery, rs(o.deliveryTotal))}${cents(o.discount) ? row(w.discount, `- ${rs(o.discount)}`) : ''}${row(`<b>${w.total}</b>`, `<b>${rs(o.total)}</b>`)}${refund ? row(w.refund, rs(money(refund))) : ''}</table>`);
  }

  /** For the parcel. Without prices when the buyer of a gift hides them (CHK-10). */
  async packingSlip(o: FullOrder, p: Parcel, language: Lang) {
    const w = words[language];
    const { shops, places } = await this.views.names([p]);
    const prices = !o.gift?.hidePrices;
    const buyer = o.gift && (await this.users.find(o.userId))!;
    const place = places.get(p.delivery.pickupLocationId ?? '');
    return this.page(language, `${w.slip} ${p.number}`, `
      ${prices ? '' : `<p class="screen">${w.noBill}</p>`}<p>${w.from}: <b>${esc(shops.get(p.storeId)!.name)}</b></p>
      ${p.delivery.method === M.Pickup ? `<p>${w.pickup}: <b>${esc(place?.name)}</b>, ${esc(place?.address)}<br>${esc(o.receiverName)} ${esc(o.receiverPhone)}</p>` : await this.address(o, w)}
      ${buyer ? `<p>${w.buyer}: ${esc(buyer.name)}</p>` : ''}${o.gift?.message ? `<blockquote>${esc(o.gift.message)}</blockquote>` : ''}${this.items(p, language, prices)}${o.note && !o.gift ? `<p>${w.note}: ${esc(o.note)}</p>` : ''}`);
  }

  private items(p: Parcel, lang: Lang, prices: boolean) {
    const w = words[lang];
    return `<table><tr><th>${w.item}</th><th>${w.qty}</th>${prices ? `<th>${w.price}</th><th>${w.total}</th>` : ''}</tr>${p.items.map((i) => `<tr><td>${esc(i.productName[lang] ?? i.productName.en ?? Object.values(i.productName)[0])}${i.optionName ? ` · ${esc(i.optionName)}` : ''}</td><td>${i.quantity} ${esc(i.unit)}</td>${prices ? `<td>${rs(i.unitPrice)}</td><td>${rs(i.lineTotal)}</td>` : ''}</tr>`).join('')}
      ${prices ? `<tr><td colspan="3">${w.delivery}</td><td>${rs(p.deliveryCharge)}</td></tr>` : ''}</table>`;
  }
  private async address(o: FullOrder, w: (typeof words)[Lang]) {
    if (!o.addressLine) return '';
    const district = (await this.geo.tree()).flatMap((p) => p.districts).find((d) => d.id === o.districtId)!;
    return `<p>${w.to}: <b>${esc(o.receiverName)}</b><br>${esc(o.addressLine)}, ${esc(o.town)}, ${esc(w === words.si ? district.name.si : w === words.ta ? district.name.ta : district.name.en)}<br>${esc(o.receiverPhone)}</p>`;
  }
  private page(lang: Lang, title: string, body: string) {
    return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>
      body{font:15px/1.5 system-ui,"Noto Sans Sinhala","Noto Sans Tamil","Iskoola Pota",sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#123}header{color:#15803d;font-weight:800;font-size:20px}h1{font-size:22px}h2{font-size:16px;margin-top:24px}
      table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid #dde}td:last-child,th:last-child{text-align:right}.sum{margin-top:24px}blockquote{border-left:4px solid #facc15;margin:0;padding:4px 12px}.screen{background:#fef9c3;padding:8px 12px}@media print{.screen{display:none}}
      </style></head><body><header>ApePola · අපේ පොළ</header><h1>${esc(title)}</h1>${body}</body></html>`;
  }
}
