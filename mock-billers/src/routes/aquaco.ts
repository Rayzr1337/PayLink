import express, { Router, type Request, type Response } from 'express';
import { toPiasters, waitMs, type MockBillersState } from '../state';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function extractXmlTag(xml: string, tagName: string): string | null {
  const regex = new RegExp(
    `<(?:[\\w-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tagName}>`,
    'i',
  );
  const match = regex.exec(xml);
  return match ? match[1].trim() : null;
}

function sendXml(res: Response, statusCode: number, xml: string): void {
  res.status(statusCode).type('application/xml; charset=utf-8').send(xml);
}

export function createAquaCoRouter(state: MockBillersState): Router {
  const router = Router();

  router.post(
    '/aquaco/soap',
    express.text({ type: ['application/xml', 'text/xml', '*/*'] }),
    async (req: Request, res: Response) => {
      const ctrl = state.getControl('aquaco');
      if (ctrl.mode === 'down') {
        sendXml(
          res,
          503,
          '<Fault><Code>E500</Code><Message>AquaCo service unavailable</Message></Fault>',
        );
        return;
      }

      await waitMs(ctrl.delayMs);

      const xml = typeof req.body === 'string' ? req.body : '';

      if (/<(?:[\w-]+:)?InquiryRequest\b/i.test(xml)) {
        const accountNo = extractXmlTag(xml, 'AccountNo');
        if (!accountNo) {
          sendXml(
            res,
            400,
            '<Fault><Code>E400</Code><Message>AccountNo is required</Message></Fault>',
          );
          return;
        }
        sendXml(
          res,
          200,
          `<InquiryResponse><AmountDue>${escapeXml(state.defaultAquaCoDue)}</AmountDue></InquiryResponse>`,
        );
        return;
      }

      if (/<(?:[\w-]+:)?PayRequest\b/i.test(xml)) {
        const reference = extractXmlTag(xml, 'Ref');
        const accountNo = extractXmlTag(xml, 'AccountNo');
        const amount = extractXmlTag(xml, 'Amount');

        if (!reference || !accountNo || !amount) {
          sendXml(
            res,
            400,
            '<Fault><Code>E400</Code><Message>Ref, AccountNo, and Amount are required</Message></Fault>',
          );
          return;
        }

        if (ctrl.mode === 'refuse') {
          state.recordPayment('aquaco', reference, amount, 'REFUSED');
          sendXml(
            res,
            200,
            '<PayResponse><Code>E500</Code><Message>Internal error at AquaCo</Message></PayResponse>',
          );
          return;
        }

        let amountPiasters: number;
        let duePiasters: number;
        try {
          amountPiasters = toPiasters(amount);
          duePiasters = toPiasters(state.defaultAquaCoDue);
        } catch {
          sendXml(
            res,
            400,
            '<PayResponse><Code>E400</Code><Message>Invalid amount</Message></PayResponse>',
          );
          return;
        }

        if (amountPiasters > duePiasters) {
          state.recordPayment('aquaco', reference, amount, 'REFUSED');
          sendXml(
            res,
            200,
            '<PayResponse><Code>E101</Code><Message>Payment amount exceeds bill amount</Message></PayResponse>',
          );
          return;
        }

        const receiptId = state.nextReceiptId('AQ');
        state.recordPayment('aquaco', reference, amount, 'PAID');
        sendXml(
          res,
          200,
          `<PayResponse><Code>00</Code><ReceiptId>${escapeXml(receiptId)}</ReceiptId></PayResponse>`,
        );
        return;
      }

      if (/<(?:[\w-]+:)?StatusRequest\b/i.test(xml)) {
        const reference = extractXmlTag(xml, 'Ref');
        const found = reference ? state.payments.aquaco.get(reference) : null;
        sendXml(
          res,
          200,
          `<StatusResponse><Status>${found ? found.status : 'NOT_FOUND'}</Status></StatusResponse>`,
        );
        return;
      }

      sendXml(
        res,
        400,
        '<Fault><Code>E400</Code><Message>Unknown SOAP operation</Message></Fault>',
      );
    },
  );

  return router;
}
