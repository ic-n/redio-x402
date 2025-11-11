import {
    Connection,
    ParsedInstruction,
    ParsedTransactionWithMeta,
    PublicKey,
} from '@solana/web3.js';
import { PaymentVerification, SolanaConfig } from '../types/index.js';

export class SolanaPaymentVerifier {
    private connection: Connection;
    private cashMint: PublicKey;
    private cashDecimals: number;

    constructor(config: SolanaConfig) {
        this.connection = new Connection(config.rpcUrl, 'confirmed');
        this.cashMint = new PublicKey(config.cashMint);
        this.cashDecimals = config.cashDecimals;
    }

    async verifyPayment(
        signature: string,
        expectedRecipient: string,
        expectedAmount: number,
        maxAgeSeconds = 60 * 5
    ): Promise<PaymentVerification> {
        try {
            const tx = await this.connection.getParsedTransaction(signature, {
                maxSupportedTransactionVersion: 0,
                commitment: 'confirmed',
            });

            if (!tx) {
                return {
                    valid: false,
                    signature,
                    amount: 0,
                    payer: '',
                    recipient: '',
                    timestamp: 0,
                    error: 'Transaction not found',
                };
            }

            const txTime = tx.blockTime || 0;
            const now = Math.floor(Date.now() / 1000);
            if (now - txTime > maxAgeSeconds) {
                return {
                    valid: false,
                    signature,
                    amount: 0,
                    payer: '',
                    recipient: '',
                    timestamp: txTime,
                    error: `Transaction too old (${now - txTime}s ago)`,
                };
            }

            // if err is not nil
            if (tx.meta?.err) {
                return {
                    valid: false,
                    signature,
                    amount: 0,
                    payer: '',
                    recipient: '',
                    timestamp: txTime,
                    error: 'Transaction failed on-chain',
                };
            }

            const transfer = this.parseTokenTransfer(tx);
            if (!transfer) {
                return {
                    valid: false,
                    signature,
                    amount: 0,
                    payer: '',
                    recipient: '',
                    timestamp: txTime,
                    error: 'No valid token transfer found',
                };
            }

            if (transfer.recipient !== expectedRecipient) {
                return {
                    valid: false,
                    signature,
                    amount: transfer.amount,
                    payer: transfer.payer,
                    recipient: transfer.recipient,
                    timestamp: txTime,
                    error: `Wrong recipient: expected ${expectedRecipient}, got ${transfer.recipient}`,
                };
            }

            if (transfer.amount < expectedAmount) {
                return {
                    valid: false,
                    signature,
                    amount: transfer.amount,
                    payer: transfer.payer,
                    recipient: transfer.recipient,
                    timestamp: txTime,
                    error: `Insufficient amount: expected ${expectedAmount}, got ${transfer.amount}`,
                };
            }

            return {
                valid: true,
                signature,
                amount: transfer.amount,
                payer: transfer.payer,
                recipient: transfer.recipient,
                timestamp: txTime,
            };
        } catch (error) {
            return {
                valid: false,
                signature,
                amount: 0,
                payer: '',
                recipient: '',
                timestamp: 0,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    private parseTokenTransfer(
        tx: ParsedTransactionWithMeta
    ): { payer: string; recipient: string; amount: number } | null {
        const instructions = tx.transaction.message.instructions;

        for (const ix of instructions) {
            if ('parsed' in ix) {
                const parsed = (ix as ParsedInstruction).parsed;

                if (
                    parsed.type === 'transfer' ||
                    parsed.type === 'transferChecked'
                ) {
                    const info = parsed.info;

                    // todo: check coin CA too, so no fraud, but idk CA of CASH yet.
                    // wen CA?????
                    if (
                        info.cashMint &&
                        info.mint !== this.cashMint.toBase58()
                    ) {
                        continue;
                    }

                    const amount =
                        info.tokenAmount?.uiAmount ||
                        info.amount / Math.pow(10, this.cashDecimals);

                    return {
                        payer: info.source || info.authority,
                        recipient: info.destination,
                        amount,
                    };
                }
            }
        }

        return null;
    }

    async getCASHBalance(address: string): Promise<number> {
        try {
            const pubkey = new PublicKey(address);
            const tokenAccounts =
                await this.connection.getParsedTokenAccountsByOwner(pubkey, {
                    mint: this.cashMint,
                });

            if (tokenAccounts.value.length === 0) {
                return 0;
            }

            const balance =
                tokenAccounts.value[0].account.data.parsed.info.tokenAmount
                    .uiAmount;
            return balance;
        } catch {
            return 0;
        }
    }
}
