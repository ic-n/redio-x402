import { storage } from '../storage/db.js';
import {
    PaymentProof,
    Paywall,
    X402PaymentHeaders,
    X402PaymentRequired,
} from '../types/index.js';
import { SolanaPaymentVerifier } from './verify.js';

export class X402Handler {
    constructor(
        private verifier: SolanaPaymentVerifier,
        private cashMint: string
    ) {}

    generate402Response(paywall: Paywall): X402PaymentRequired {
        return {
            statusCode: 402,
            message: 'Payment Required',
            payment: {
                amount: paywall.priceUSDC,
                currency: 'CASH',
                recipient: paywall.recipientAddress,
                network: 'solana',
                methods: [
                    {
                        type: 'solana-transfer',
                        token: 'CASH',
                        mint: this.cashMint,
                        recipient: paywall.recipientAddress,
                    },
                ],
            },
            paywall: {
                id: paywall.id,
                targetUrl: paywall.targetUrl,
            },
        };
    }

    generate402Headers(paywall: Paywall): X402PaymentHeaders {
        return {
            'X-Payment-Required': 'true',
            'X-Payment-Amount': paywall.priceUSDC.toString(),
            'X-Payment-Currency': 'CASH',
            'X-Payment-Recipient': paywall.recipientAddress,
            'X-Payment-Network': 'solana',
        };
    }

    async verifyAndGrantAccess(
        paywallId: string,
        paymentProof: PaymentProof
    ): Promise<{ granted: boolean; error?: string }> {
        const paywall = storage.getPaywall(paywallId);
        if (!paywall) {
            return { granted: false, error: 'Paywall not found' };
        }

        if (storage.isSignatureUsed(paymentProof.signature)) {
            return { granted: false, error: 'Payment already used' };
        }

        const verification = await this.verifier.verifyPayment(
            paymentProof.signature,
            paywall.recipientAddress,
            paywall.priceUSDC
        );

        if (!verification.valid) {
            return {
                granted: false,
                error: verification.error || 'Payment verification failed',
            };
        }

        storage.logAccess({
            paywallId,
            accessedAt: new Date(),
            payer: verification.payer,
            signature: paymentProof.signature,
            amount: verification.amount,
        });

        storage.incrementAccessCount(paywallId);

        return { granted: true };
    }

    extractPaymentProof(
        headers: Record<string, string | undefined>
    ): PaymentProof | null {
        const signature = headers['x-payment-signature'];
        const amount = headers['x-payment-amount'];
        const token = headers['x-payment-token'];
        const timestamp = headers['x-payment-timestamp'];
        const payer = headers['x-payment-payer'];

        if (!signature || !amount || !token || !timestamp || !payer) {
            return null;
        }

        if (token !== 'CASH') {
            return null;
        }

        return {
            signature,
            amount: parseFloat(amount),
            token: 'CASH',
            timestamp: parseInt(timestamp, 10),
            payer,
        };
    }
}
