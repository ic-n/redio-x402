# Redio - Instant affiliate payouts

-   [redio.app](https://redio.app)
-   [x.com/useredio](https://x.com/useredio/status/1988356956268982707)
-   [presentation](https://docs.google.com/presentation/d/1WUmCA6lXiIbz1cy06-BKcmUH34DNhrEtG6Bw-IcqNYQ/edit?slide=id.p#slide=id.p)

We building solutions for affiliate marketing, and we got an idea for making affiliate marketing possible for AI agents. With redio x402 you can turn **any URL** into a paywalled link using the **x402 protocol**. Built on **Solana + CASH stablecoin** with full **MCP (AI agent)** integration.

```mermaid
flowchart TD
A["Affiliate (human or ai)"] -->|uses| B[MCP Tools or REST API]
A1[User or AI Agent] -->|uses| B1[MCP Tools or REST API]
B -->|create_paywall| C1["Register Paywall (/register-paywall)"]
B1 -->|list/get/access_paywall| C2["Paywall API (/paywalls, /go/:id)"]
C1 --> D[Redio x402 Server]
C2 --> D
D -->|returns| E[402 Payment Required]
E -->|pay in CASH| F[Solana Network]
F -->|verifies tx| G[On-chain Payment Verification]
G --> H[Proxy Engine unlocks content]
H --> I[Creator earns CASH income]
I --> J[MCP reports back]
```

## 💡 How It Works

1. **Register a paywall** → Any URL becomes payment-gated
2. **Pay with CASH** → Users send micropayments on Solana
3. **Access unlocked** → Verified payments proxy real content
4. **AI agents supported** → Create & access paywalls autonomously

## 🧠 Stack

-   TypeScript + Fastify
-   Solana Web3.js + CASH SPL token
-   MCP SDK for agent tools
-   REST + x402 protocol compliant

## 📬 API

-   `POST /register-paywall` → create a new paywall
-   `GET /go/:id` → access (requires x402 payment)
-   `GET /paywalls` → list all paywalls
-   `DELETE /paywalls/:id` → remove one
