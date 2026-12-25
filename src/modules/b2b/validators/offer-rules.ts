import { UnprocessableEntityException } from '@nestjs/common';

type Level = { minQty: number; unitPrice: number };
/** B2B-16. `retail` gives the normal price for a quantity, and is missing for something sold only in wholesale. */
export function checkLevels(levels: Level[], retail?: (quantity: number) => number) {
  const stop = (code: string, message: string, level: number) => { throw new UnprocessableEntityException({ code, message, level: level + 1 }); };
  for (const [i, l] of levels.entries()) {
    if (i && l.minQty <= levels[i - 1].minQty) stop('QUANTITY_ORDER', 'Each quantity must be higher than the one before.', i);
    if (i && l.unitPrice >= levels[i - 1].unitPrice) stop('PRICE_ORDER', 'Each price must be lower than the one before.', i);
    if (retail && Math.round(l.unitPrice * 100) >= Math.round(retail(l.minQty) * 100)) stop('ABOVE_RETAIL', `The price must be lower than the normal price for ${l.minQty}, which is Rs. ${retail(l.minQty).toFixed(2)}.`, i);
  }
}
