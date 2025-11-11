import { createClient } from 'redis';
import {
    AccessLog,
    Paywall,
    PaywallNotFoundError,
    PaywallStore,
} from '../types/index.js';

class Storage {
    private store: PaywallStore = {
        paywalls: new Map(),
        accessLogs: new Map(),
    };

    createPaywall(paywall: Paywall): Paywall {
        this.store.paywalls.set(paywall.id, paywall);
        this.store.accessLogs.set(paywall.id, []);
        return paywall;
    }

    getPaywall(id: string): Paywall | undefined {
        return this.store.paywalls.get(id);
    }

    getPaywallOrThrow(id: string): Paywall {
        const paywall = this.getPaywall(id);
        if (!paywall) {
            throw new PaywallNotFoundError(id);
        }
        return paywall;
    }

    getAllPaywalls(filter?: { createdBy?: string }): Paywall[] {
        let paywalls = Array.from(this.store.paywalls.values());

        if (filter?.createdBy) {
            paywalls = paywalls.filter((p) => p.createdBy === filter.createdBy);
        }

        return paywalls.sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        );
    }

    incrementAccessCount(id: string): void {
        const paywall = this.getPaywallOrThrow(id);
        paywall.accessCount += 1;
        this.store.paywalls.set(id, paywall);
    }

    logAccess(log: AccessLog): void {
        const logs = this.store.accessLogs.get(log.paywallId) || [];
        logs.push(log);
        this.store.accessLogs.set(log.paywallId, logs);
    }

    getAccessLogs(paywallId: string): AccessLog[] {
        return this.store.accessLogs.get(paywallId) || [];
    }

    isSignatureUsed(signature: string): boolean {
        for (const logs of this.store.accessLogs.values()) {
            if (logs.some((log) => log.signature === signature)) {
                return true;
            }
        }
        return false;
    }

    getStats(): {
        totalPaywalls: number;
        totalAccesses: number;
        totalRevenue: number;
    } {
        const paywalls = Array.from(this.store.paywalls.values());
        const totalPaywalls = paywalls.length;
        const totalAccesses = paywalls.reduce(
            (sum, p) => sum + p.accessCount,
            0
        );

        let totalRevenue = 0;
        for (const logs of this.store.accessLogs.values()) {
            totalRevenue += logs.reduce((sum, log) => sum + log.amount, 0);
        }

        return { totalPaywalls, totalAccesses, totalRevenue };
    }
}

const redis = createClient({
    url: 'redis://127.0.0.1:6379', //  docker run -d --name redis-local -p 6379:6379 redis
});

redis.connect().catch(console.error);

class RedisStorage {
    async createPaywall(paywall: Paywall): Promise<Paywall> {
        await redis.hSet(`paywall:${paywall.id}`, paywall as any);
        await redis.set(`paywall:${paywall.id}:accessLogs`, JSON.stringify([]));
        return paywall;
    }

    async getPaywall(id: string): Promise<Paywall | undefined> {
        const data = await redis.hGetAll(`paywall:${id}`);
        if (!data || !data.id) return undefined;
        return {
            ...data,
            createdAt: new Date(data.createdAt),
            accessCount: Number(data.accessCount || 0),
        } as Paywall;
    }

    async getPaywallOrThrow(id: string): Promise<Paywall> {
        const paywall = await this.getPaywall(id);
        if (!paywall) throw new PaywallNotFoundError(id);
        return paywall;
    }

    async getAllPaywalls(filter?: { createdBy?: string }): Promise<Paywall[]> {
        const keys = await redis.keys('paywall:*');
        const paywalls: Paywall[] = [];
        for (const key of keys) {
            if (key.includes(':accessLogs')) continue;
            const data = await redis.hGetAll(key);
            if (data && data.id) {
                const p = {
                    ...data,
                    createdAt: new Date(data.createdAt),
                    accessCount: Number(data.accessCount || 0),
                } as Paywall;
                if (!filter?.createdBy || p.createdBy === filter.createdBy) {
                    paywalls.push(p);
                }
            }
        }
        return paywalls.sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        );
    }

    async incrementAccessCount(id: string): Promise<void> {
        const paywall = await this.getPaywallOrThrow(id);
        paywall.accessCount = (paywall.accessCount || 0) + 1;
        await redis.hSet(`paywall:${id}`, paywall as any);
    }

    async logAccess(log: AccessLog): Promise<void> {
        const key = `paywall:${log.paywallId}:accessLogs`;
        const raw = await redis.get(key);
        const logs = raw ? JSON.parse(raw) : [];
        logs.push(log);
        await redis.set(key, JSON.stringify(logs));
    }

    async getAccessLogs(paywallId: string): Promise<AccessLog[]> {
        const key = `paywall:${paywallId}:accessLogs`;
        const raw = await redis.get(key);
        return raw ? JSON.parse(raw) : [];
    }

    async isSignatureUsed(signature: string): Promise<boolean> {
        const keys = await redis.keys('paywall:*:accessLogs');
        for (const key of keys) {
            const raw = await redis.get(key);
            if (!raw) continue;
            const logs: AccessLog[] = JSON.parse(raw);
            if (logs.some((l) => l.signature === signature)) return true;
        }
        return false;
    }

    async getStats(): Promise<{
        totalPaywalls: number;
        totalAccesses: number;
        totalRevenue: number;
    }> {
        const paywalls = await this.getAllPaywalls();
        const totalPaywalls = paywalls.length;
        const totalAccesses = paywalls.reduce(
            (sum, p) => sum + (p.accessCount || 0),
            0
        );

        let totalRevenue = 0;
        const logKeys = await redis.keys('paywall:*:accessLogs');
        for (const key of logKeys) {
            const raw = await redis.get(key);
            if (!raw) continue;
            const logs: AccessLog[] = JSON.parse(raw);
            totalRevenue += logs.reduce((sum, log) => sum + log.amount, 0);
        }

        return { totalPaywalls, totalAccesses, totalRevenue };
    }
}

export const storage = new Storage(); //RedisStorage();
