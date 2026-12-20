# Shiokuri 仕送り — money home, with rules

**仕送り (shiokuri)** is Japanese for money sent home to support family. Shiokuri lets the person sending it attach rules to the money, and a Soroban contract on Stellar enforces them.

> Built for **Stellar Hacks: Full Orbit** (Dec 2026).
>
> **▶ Try it now: [shiokuri.vercel.app](https://shiokuri.vercel.app)** (demo mode, no wallet needed: same rules as the contract, try to break them)

![Shiokuri](docs/screenshots/desktop.png)

| Over the limit | Wrong school wallet | Agent on a leash |
|---|---|---|
| ![](docs/screenshots/blocked-daily-limit.png) | ![](docs/screenshots/blocked-recipient-locked.png) | ![](docs/screenshots/agent.png) |

| 2-of-3 release | Fake account change, stopped | Where the money went |
|---|---|---|
| ![](docs/screenshots/emergency-released.png) | ![](docs/screenshots/account-change.png) | ![](docs/screenshots/payment-record.png) |

## The problem

Nigeria receives about $20B a year in remittances. Money lands with no rules and no visibility: school fees get spent on other things, nobody can tell where the money went, and the person abroad has to choose between sending money and trusting blindly, or not sending at all.

## What Shiokuri does

The sender (say, Auntie Ngozi in London) funds a family **vault** and sets the rules. Mum in Lagos spends from it on her phone.

| Rule | How the vault enforces it |
|---|---|
| 🍲 **Daily allowance** | `spend` fails with `DailyLimitExceeded` past the daily cap; it resets each day |
| 🎓 **Locked pots** | `pay_pot` fails with `RecipientLocked` unless the recipient is the pot's locked recipient (the school's wallet) |
| 🚨 **Emergency fund** | Released only when **2 of 3** guardians call `approve_emergency` |
| 🤖 **Agent on a leash** | `agent_pay` works only to allow-listed merchants and under the agent's own daily cap. Mum or the sender can `revoke_agent` instantly |
| 🔁 **Changing a locked account** | If the school really changes its account: the sender or Mum calls `propose_recipient`, **someone else** in the family calls `approve_recipient`, then a **48-hour wait** in which anyone can `cancel_recipient`. Only then can `apply_recipient` switch it. One person, or one fake "new account" message, can't redirect the fees |
| 🧾 **A record of every payment** | Every naira that leaves the vault (allowance, school fees, bills, emergency, reclaim) is kept on-chain: where it went, how much, and for allowance spending, what it was for (`spend` takes a short note). The sender reads it in the app |
| 🌱 **Grow while it waits** (opt-in) | Mum can choose `grow_pot`: the pot is lent to a **Blend** pool until 7 days before it's due, then `unlock` brings it home. Interest goes to her allowance. Off by default, and the app shows the risks before she can turn it on |

## "How do you know what the money is spent on?"

The sender chooses how much control each part of the money gets:

| Part | Where it can go | What the sender sees |
|---|---|---|
| School fees | **Only** the school's account. Nothing else is possible | Each payment, to the school |
| Bills | **Only** the merchants the sender approved (data, electricity), up to a daily cap | Each payment, to which merchant |
| Emergency | Only where **2 of 3** relatives approve, after seeing where it's going | Each release, to whom |
| Daily allowance | Anywhere, up to a daily cap the sender sets | Each payment, to whom, and what Mum said it was for |

The allowance is meant to be Mum's own money for daily life, so it isn't locked to shops. Instead it's capped per day, and every payment is kept on-chain where she can't edit or hide it. Anything the sender wants spent on one thing only goes in a locked pot. If the sender stops trusting how the allowance is used, they can lower the daily limit or `reclaim` unspent allowance at any time.

## 🫆 Mum's fingerprint

Nothing leaves Mum's side of the vault without her fingerprint.

- **Live (testnet):** Mum's wallet is a Stellar **smart account secured by a passkey** (Smart Account Kit, SDF's testnet deployments). Tap *Set up* in the app; Windows Hello, Touch ID or a phone fingerprint creates it. SDF's testnet relayer pays the fees, so she never needs XLM or a seed phrase. Deploy the vault with her address: `MUM_ADDRESS=C... ./scripts/deploy-grow.sh`. From then on every payment, school fee, grow and SOS is signed with her fingerprint. The vault needs no changes, because every check is plain `require_auth`.
- **Public demo:** a real device passkey approves Mum's actions. Cancel it and nothing moves ("Not approved"). Devices without a fingerprint, face or PIN unlock skip the check so the demo still works.

**Who it's for:** diaspora families who already send money home every month, and the people at home who receive it. It doesn't ask them to learn crypto: amounts show in naira, and Mum's wallet can be a passkey.

## Quick look (no wallet needed)

Open **https://shiokuri.vercel.app**, or run it locally:

```bash
cd app && npm install && npm run dev
```

Open http://localhost:5173. With no vault configured the app runs in **demo mode**: an in-browser copy of the vault with the same rules, same order of checks and same error codes as the contract (`app/src/lib/demoVault.ts`). The panel on the right walks through six ways to try to break it.

## How money goes in, and who can use it

**The public demo** ([shiokuri.vercel.app](https://shiokuri.vercel.app)) needs no wallet and no sign-up. The money is pretend and stays in your browser, but every rule is the same as the contract's.

**A real vault on Stellar testnet** takes no command line:

1. **The person receiving** opens `shiokuri.vercel.app/?receive` on their phone and taps **Create my fingerprint wallet**. That makes a passkey smart account with no app, seed phrase or XLM needed. They send the address it shows to the sender.
2. **The sender** opens **Help → Start a vault** (or `/?start`) and connects a Stellar wallet (Freighter, xBull, …). They enter who receives, the daily limit, the school's address and due date, and 1–5 relatives who guard the emergency fund. One signature deploys the vault from the installed contract Wasm, and a second locks the school fees.
3. The app gives a **family link** (`?vault=C…`) that opens the vault on any phone with everyone's names. Each person signs with their own wallet or fingerprint, so nobody can act as someone else.
4. **Money goes in** with **Add money**: the sender picks a part (allowance, school fees, emergency) and an amount, then signs in their wallet. This calls `fund(from, target, amount)`. New vaults hold Circle's testnet USDC, which is free from [faucet.circle.com](https://faucet.circle.com).

Not built yet: buying USDC with a bank card or transfer, and cashing out to naira. On Stellar these go through licensed anchors (SEP-24), so the sender would pay in pounds and the vault would receive USDC.

## Test the fingerprint on your phone

Passkeys need a secure (https) page, so a plain LAN address won't work on a phone. This opens a temporary https link to your laptop and prints a QR code:

    cd app
    npm run phone            # live vault (uses app/.env.local)
    npm run phone -- --demo  # demo mode

Scan the QR code with your phone, tap **Set up fingerprint**, then pay something. If setup fails, the card now shows the browser's exact reason.

## How to run on Stellar testnet

Requirements: [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.x, Rust with `rustup target add wasm32v1-none`, Node 22.12+.

```bash
./scripts/deploy.sh            # accounts, test USDC, vault, rules, funding, .env files
cd app && npm install && npm run dev      # app now talks to the live vault
cd agent && npm install && npm run demo   # agent pays bills through x402 merchants
```

`deploy.sh` creates funded testnet accounts (prefixed `shk-`), issues a **test USDC asset** (our own issuer, not Circle's), deploys the vault with its constructor, adds the school pot, gives the agent its leash (₦7,500 / $5 a day, DataPlug and PowerHub only), funds the vault ($100 allowance, $300 school, $200 emergency), and writes `app/.env.local` and `agent/.env`.

To sign in the app as Mum, the sender or a guardian, import that test key into Varial: `stellar keys secret shk-mum`.

### Try the rules from the CLI

```bash
V=$(grep VITE_VAULT_ID app/.env.local | cut -d= -f2)
# Over the daily cap → Error(Contract, #3) DailyLimitExceeded
stellar contract invoke --id $V --source shk-mum --network testnet -- spend --to $(stellar keys address shk-market) --amount 120000000
# School fees to the wrong wallet → Error(Contract, #5) RecipientLocked
stellar contract invoke --id $V --source shk-mum --network testnet -- pay_pot --name school --to $(stellar keys address shk-market) --amount 10000000
# The right school → succeeds
stellar contract invoke --id $V --source shk-mum --network testnet -- pay_pot --name school --to $(stellar keys address shk-school) --amount 10000000
```

Blocked calls fail in simulation, so no transaction is submitted and no money moves.

## On-chain proof (Stellar testnet)

Deployed and exercised on testnet on 18 Dec 2026. The first vault and the grow vault run the earlier contract; the safety-rules vault runs the current one.

| What | ID / hash |
|---|---|
| Vault contract | [`CACZWNJWNFIDJEDJJMCCTM2XP574ICC5Y7GOPYUROI2GVDRPBDNZQBWA`](https://stellar.expert/explorer/testnet/contract/CACZWNJWNFIDJEDJJMCCTM2XP574ICC5Y7GOPYUROI2GVDRPBDNZQBWA) |
| Test USDC token | [`CC23RGZSA2MARBZ7FJICVZ4TLLUP2VDVL6ZRPNHS2MH3ZK5GBJBXOUXN`](https://stellar.expert/explorer/testnet/contract/CC23RGZSA2MARBZ7FJICVZ4TLLUP2VDVL6ZRPNHS2MH3ZK5GBJBXOUXN) |
| Setup: constructor, school pot, agent leash, 3 fundings | see the vault's [history](https://stellar.expert/explorer/testnet/contract/CACZWNJWNFIDJEDJJMCCTM2XP574ICC5Y7GOPYUROI2GVDRPBDNZQBWA) |
| ✅ School fees paid to the school wallet | [`b71cf9af…f02a9`](https://stellar.expert/explorer/testnet/tx/b71cf9afac7dc5659797abdec47f31454481bea2c228fe24b7d952f6832f02a9) |
| ✅ Agent paid DataPlug over x402 | [`5ebc68ac…130f0`](https://stellar.expert/explorer/testnet/tx/5ebc68ac5921aabdab471617ac75e15c9c22e1f63a8bcf6741a16f49768130f0) |
| ✅ Agent paid PowerHub over x402 | [`1230ab2f…4fca1`](https://stellar.expert/explorer/testnet/tx/1230ab2f2e25b8be3568de2cddbe87e0b01109e9058806abfe20e3615e54fca1) |
| ✅ Emergency: 2nd of 3 guardians approved, $150 released to the hospital | [`894015dc…e69f1`](https://stellar.expert/explorer/testnet/tx/894015dc3f347792e7f7c0cc9cfda984f06d889892786bb10926a07d525e69f1) |

**Grow while it waits, on Blend's testnet v2.1 pool** (vault [`CCKUYLQO…BSR3L6`](https://stellar.expert/explorer/testnet/contract/CCKUYLQOA4SRUDZ5EEVYN5DGSNGQT2XCLLTP36G2Y2O56XEMMWBSR3L6), Blend pool [`CB3447A4…OA52Q`](https://stellar.expert/explorer/testnet/contract/CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q)):

| What | ID / hash |
|---|---|
| 🌱 Mum chooses to grow the $300 school pot (lent to Blend) | [`da7881a7…dccfc`](https://stellar.expert/explorer/testnet/tx/da7881a7918ceb5a974c9daa611ea1d6239863058db80ff75e78cc50ebfdccfc) |
| 🌱 Mum stops: Blend returns 300.00034 USDC, interest 0.00034 → allowance (3m35s ≈ 16.6%/yr, testnet rate) | [`024157dc…43548`](https://stellar.expert/explorer/testnet/tx/024157dc8d449a0c4fdd5b4a5d9226bba6c5261de511d71dbecdf28bc2043548) |

**Safety rules, on the current contract** (vault [`CD5FCFAY…YS43A`](https://stellar.expert/explorer/testnet/contract/CD5FCFAYSZVXWPYQ2Q7ZX3EW2C52KAI54WCC6O5EC5J4SKGX7MMYS43A), deployed 18 Dec 2026, run with `./scripts/prove-rules.sh`):

| What | Result |
|---|---|
| ✅ Mum pays the market $3 with the note "rice and pepper" (kept in the on-chain record) | [`5905954c…9c34c`](https://stellar.expert/explorer/testnet/tx/5905954ce0a1da98c87810b0f48c611d48a0bb5e942e3af7289cef51cff9c34c) |
| ⛔ A note longer than 64 bytes | `Error(Contract, #25)` NoteTooLong |
| ✅ Sender proposes a new account for the school pot | [`ffdd571b…0b324`](https://stellar.expert/explorer/testnet/tx/ffdd571b04cba6fcd9d641b5ee828f7fa9fa8c92c367c6b753fe846e9a60b324) |
| ⛔ Sender approves their own proposal | `Error(Contract, #10)` AlreadyApproved |
| ⛔ Applying it with no second approval | `Error(Contract, #22)` ChangeNotReady |
| ✅ Uncle Tunde approves; the 48-hour wait starts | [`dd984cae…8d69c`](https://stellar.expert/explorer/testnet/tx/dd984caecd86a6f9e0ae8ce8e0356a868dc24c3f441c9ac7bcac711c9038d69c) |
| ⛔ Applying it before 48 hours | `Error(Contract, #22)` ChangeNotReady |
| ✅ Chidi cancels it; the school's account is unchanged | [`ffca40fc…1f158`](https://stellar.expert/explorer/testnet/tx/ffca40fc36468b19363c3f5d4301391f66c6823c17902527a90f98167961f158) |
| ✅ Proposed again and approved, left counting down | [`8a39b21d…63f84`](https://stellar.expert/explorer/testnet/tx/8a39b21d05089e3130791685734a4ff0ef838ade9c6c6ecddedb027c66d63f84), [`d4705978…d2852`](https://stellar.expert/explorer/testnet/tx/d47059789ac80adddb912fee292aa914cd3a7fe24b0cf2d08d8a965e414d2852) |
| ✅ Mum asks for $50 for the hospital; Tunde approves | [`9db11ef7…467ba`](https://stellar.expert/explorer/testnet/tx/9db11ef752200fe112dfce7b0ee30284c057c36b651ac04214b356b5605467ba), [`5c657b81…a317b`](https://stellar.expert/explorer/testnet/tx/5c657b81bd98b92dba13054f5e05ee0bccbadaa4fb760ef7687e73b39d3a317b) |
| ✅ The request is swapped for $190 to a market wallet (Tunde's approval is cleared) | [`fa06c09e…4ee61`](https://stellar.expert/explorer/testnet/tx/fa06c09e698b4f0a777485bfa5cc5607ef932a71a94ed59dab0ae7ac3f44ee61) |
| ⛔ Auntie Ngozi's approval of the hospital request lands on the swapped one | `Error(Contract, #24)` RequestChanged |

Refused by the first vault (simulation fails, so nothing is submitted and no money moves):

| Attempt | Result |
|---|---|
| Mum spends $12 against a $10 daily limit | `Error(Contract, #3)` DailyLimitExceeded |
| School fees sent to a market wallet | `Error(Contract, #5)` RecipientLocked |
| Agent's 3rd bill ($4 used + $2 > $5 cap) | `Error(Contract, #8)` AgentLimitExceeded |
| Agent pays a merchant not on its list | `Error(Contract, #7)` MerchantNotAllowed |

Agent run (`npm run demo`):

```
→ GET http://localhost:4021/buy/data  (Data bundle)
← 402 Payment Required · 2 USDC to GBEPA5…
  ✓ vault.agent_pay confirmed · …/tx/5ebc68ac5921aabdab471617ac75e15c9c22e1f63a8bcf6741a16f49768130f0
← 200 OK · 10GB data bundle

→ GET http://localhost:4022/buy/power  (Electricity token)
← 402 Payment Required · 2 USDC to GCA5Y6…
  ✓ vault.agent_pay confirmed · …/tx/1230ab2f2e25b8be3568de2cddbe87e0b01109e9058806abfe20e3615e54fca1
← 200 OK · Prepaid electricity token

→ GET http://localhost:4021/buy/data  (Extra data bundle)
← 402 Payment Required · 2 USDC to GBEPA5…
  ✕ vault refused: AgentLimitExceeded (daily cap reached) — no money moved

→ GET http://localhost:4023/buy/data  (Rogue merchant)
← 402 Payment Required · 2 USDC to GCPEKN…
  ✕ vault refused: MerchantNotAllowed — no money moved
```

## Architecture

```
contracts/shiokuri_vault   Soroban contract (Rust, soroban-sdk 30) + 24 tests (5 against Blend's real pool)
app/                       React + Vite + Tailwind, mobile-first
  src/lib/demoVault.ts     same rules in the browser (demo mode)
  src/lib/liveVault.ts     testnet client: simulate → sign → send
  src/lib/passkey.ts       Mum's passkey smart account (Smart Account Kit)
  src/lib/wallet.ts        Varial & other wallets (Stellar Wallets Kit)
  src/lib/create.ts        "Start a vault": deploys a new vault from the installed Wasm
  src/lib/walletSetup.ts   test XLM, USDC trustline and faucet, from inside the app
agent/                     the bill-paying agent and x402 merchants
scripts/deploy.sh          one-command testnet setup
```

### The agent and x402

Merchants speak x402: a request without payment gets **HTTP 402** with what to pay and to whom. The agent then pays and retries with proof, and the merchant checks the proof on-chain before delivering.

The twist is **who pays**. In plain x402 the agent pays from its own wallet, so any limit lives in the agent's code. In Shiokuri the agent asks the **vault** to pay (`agent_pay`). The vault checks the allow-list and the daily cap, so even a compromised or buggy agent can't overspend. The merchant only accepts an `agent_paid` event emitted by the vault contract. Because of this, the payment scheme is a Shiokuri-specific `shiokuri-vault` scheme rather than the standard x402 facilitator flow.

## What's real and what isn't (honest status)

| Part | Status |
|---|---|
| Vault contract: allowance, pots, guardians, agent leash, events | ✅ Done, 24 tests (`cargo test`) |
| App: all screens, demo mode | ✅ Done |
| Contract on testnet: deploy, rules, pot payment, agent payments, 2-of-3 release, blocked calls | ✅ Run on testnet, hashes above |
| Start a vault from the browser (wallet connect, deploy, lock school fees) | ✅ Run on testnet from the public site with a Varial wallet |
| Add money, and the in-app wallet setup (test XLM, USDC trustline, faucet) | ✅ Built; 🟡 tested in demo mode, not yet end to end on testnet |
| App live mode for Mum's payments (spend, pay pot, emergency) | 🟡 Same signing path as above; the contract calls themselves are proven by the CLI runs above |
| Agent + x402-style merchants | ✅ Run on testnet: 2 bills paid and verified on-chain, 2 refused |
| Mum's fingerprint | ✅ Demo: real device passkey gates every Mum action (tested with Chrome's virtual authenticator: approve, cancel, no-sensor). 🟡 Live: Smart Account Kit wallet + SDF relayer wired with SDF's testnet IDs; run *Set up* then `MUM_ADDRESS=C... ./scripts/deploy-grow.sh` |
| Naira rate | 🟡 Fixed demo rate (`VITE_NGN_RATE`); a Reflector oracle feed is planned |
| Funding from other chains (Circle CCTP) | ⏳ Roadmap |
| Opt-in yield on pots (Blend) | ✅ Contract + 5 tests against Blend's real pool code; app option with risk sheet; ✅ run on testnet against Blend's v2.1 pool, hashes above |
| Changing a locked account, payment record, request binding | ✅ Contract + 7 tests; app screens; ✅ run on testnet, hashes above |
| USDC | ✅ Vaults made in the app hold Circle's testnet USDC. `deploy.sh` vaults use a test asset it issues |

## Grow while it waits (opt-in yield via Blend)

School fees are often sent months before they're due. Mum can choose to have that money earn interest while it waits.

- **Her choice, off by default.** Only the beneficiary can call `grow_pot`, and the app shows a risk sheet she must accept first: the money is lent out, the rate is variable (around 5% for Blend USDC in Dec 2026, not a promise), lending pools can lose money (a Blend pool lost $10.97m to oracle manipulation in Feb 2026), and withdrawals can be delayed when the pool is busy.
- **Comes home on time.** It can't start growing within 7 days of the due date, and anyone can call `unlock` once the due date is a week away. `stop_growing` brings it home any time. `pay_pot` brings it home first if it's still growing.
- **Interest to upkeep, fees to the school.** Principal returns to the pot; interest goes to the allowance. If the pool ever returned less than was lent, the pot shows the smaller balance. Nothing is hidden.
- **Tested against Blend's real pool code.** The tests run Blend's own compiled v2 contracts (MIT, see `contracts/shiokuri_vault/blend/`) with a borrower paying interest: a $300 school pot earned $2.17 over 84 days and the school was paid in full.
- **Testnet:** `./scripts/deploy-grow.sh` deploys a vault connected to Blend's testnet v2.1 pool, using Blend's test USDC.

## Contract API

| Function | Who signs | What it does |
|---|---|---|
| `__constructor(sender, beneficiary, token, daily_limit, guardians, threshold, yield_pool?)` | deployer | creates the vault; `yield_pool` makes growing available |
| `fund(from, target, amount)` | anyone | adds money to `Allowance`, `Emergency` or `Pot(name)` |
| `add_pot(name, recipient, due)` | sender | creates a pot locked to one recipient, needed by `due` |
| `set_daily_limit`, `set_agent`, `reclaim` | sender | change rules / take unspent allowance back |
| `spend(to, amount, note)` | beneficiary | spend within the daily allowance, saying what it's for (≤64 bytes) |
| `pay_pot(name, to, amount)` | beneficiary | pay from a pot, only to its recipient |
| `agent_pay(merchant, amount)` | agent | pay an allow-listed merchant within the agent's cap |
| `revoke_agent(by)` | sender or beneficiary | cut the agent off |
| `request_emergency(to, amount)` / `approve_emergency(guardian, to, amount)` | beneficiary / guardians | M-of-N release; an approval must name the exact request the guardian saw |
| `propose_recipient(by, name, new_recipient)` | sender or beneficiary | start changing a pot's locked recipient |
| `approve_recipient(by, name, new_recipient)` | any other family member | second person agrees; the 48-hour wait starts |
| `cancel_recipient(by, name)` | any family member | stop the change |
| `apply_recipient(name)` | anyone | switch the recipient once approved and 48 hours have passed |
| `grow_pot(name)` / `stop_growing(name)` | beneficiary | opt in to lending a pot to Blend / take it back |
| `unlock(name)` | anyone | brings a growing pot home once it's due within 7 days |
| `state()` | — | everything the app needs in one read |

Errors are typed (`DailyLimitExceeded = 3`, `RecipientLocked = 5`, `AgentLimitExceeded = 8`, …) so the app can tell the user exactly why something was refused.

## Tests

```bash
cargo test     # 24 tests: limits, day reset, locked pots, agent leash, revoke, 2-of-3 release, auth,
               # changing a locked account (two people, 48-hour wait, cancel, guard rails),
               # the payment record, swapped emergency requests,
               # and 5 yield tests against a real Blend v2 pool (grow, earn, unlock, stop, guard rails)
./scripts/prove-rules.sh   # runs the new rules (and the attacks on them) on Stellar testnet
```

## Security notes

Loopholes we closed:
- **Fake "the school changed its account" messages.** Changing a pot's recipient needs two different family members and a 48-hour public wait that anyone can cancel. The proposer can't approve their own change, and an approval names the exact new account it agrees to.
- **Swapping an emergency request after relatives looked at it.** A new request clears earlier approvals, and every approval must name the destination and amount the guardian saw (`RequestChanged` otherwise), so an approval in flight can't land on a different request.
- **"Where did the money go?"** Every payment out is kept on-chain (the last 30), not just in an app's local history.

Known limits:
- A sender who also holds a guardian key could approve their own proposals with that second key. Choose guardians who are other people.
- Guardians are set when the vault is created. Replacing a guardian (lost phone, falling out) would use the same two-people-and-a-wait pattern; it's on the roadmap.

- Every action is a plain `require_auth`, so any Stellar address works as beneficiary, guardian or agent, including passkey smart accounts.
- Per-day spending is kept in temporary storage keyed by (address, day), so it expires on its own.
- Smart Account Kit is unaudited (its own README says so). Keep this on testnet or at small value.
- This contract has not been audited.

## Roadmap

Replacing a guardian with the same two-people-and-a-wait rule · Circle CCTP funding from other chains · Reflector naira rate · live APY from the pool in the risk sheet · more pots (rent, hospital) · SMS/WhatsApp notifications to the sender.

## License

MIT
