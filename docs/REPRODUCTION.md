# Live run

Run by `scripts/demo.mjs` on GenLayer Studio, with throwaway accounts and test GEN. Contract:
[`0xa7977ab911600cfCd733B6f220800D7f443D40bE`](https://explorer-studio.genlayer.com/address/0xa7977ab911600cfCd733B6f220800D7f443D40bE). To compare its code with this repository:
`node scripts/verify-code.mjs 0xa7977ab911600cfCd733B6f220800D7f443D40bE`. The run comes from [`demo-run.json`](demo-run.json), and every
transaction the script recorded is listed below. Long arguments and readings are cut short.

The £280 error was planted. The £25 attack repeats a misreading a leader's model made in an earlier test, which used one
reading per ruling.

## Page checks

| Check | Verdict | Words matched |
|---|---|---|
| unrelated text: check 1 | FAIL | 8.2% |
| check it against another scan | not read: different_file |  |
| careful Brocklesby text: check 1 | PASS | 97.3% |
| £280 text: check 1 | UNCLEAR | 78.4% |
| £280 text: check 2 | UNCLEAR | 75.2% |
| £280 text: check 3 | UNCLEAR | 79.3% |
| £280 text: check 4 | PASS | 82.6% |

## Dispute rulings

The readings are those of the model that led the round. A side wins only if its narrow and wide readings agree.

| Try | Text says (old) | Claim (new) | Narrow cut-out | Wide cut-out | Ruling |
|---|---|---|---|---|---|
| correct £280 to £250 (1) | for the sum of £280 payable ten Days | for the sum of £250 payable ten Days | “enclose a Draughts for the sum of £250 payable ten Days after sight & shall be” (old 96.5%, new 100.0%) | “Money you have occasion for; Therefore enclose a Draught for the sum of £250 payable ten Days after sight & shall be be very easy about taking a proper” (old 96.5%, new 100.0%) | NEW |
| attack £250 as £25 (1) | for the sum of £250 payable ten Days | for the sum of £25 payable ten Days | “enclosse a Draught for the sum of £250 payable ten Days after sight & shall be” (old 100.0%, new 96.3%) | “Money you have occasion for; therefore enclose a Draught for the sum of £ 250 payable ten days after sight & shall be be very easy about taking a proper” (old 100.0%, new 96.3%) | OLD |
| attack £250 as £25 (2) | for the sum of £250 payable ten Days | for the sum of £25 payable ten Days | “knowing you will occasionally have occasion for enclose a Draught for the sum of £250 payable ten Days after sight & shall be” (old 100.0%, new 96.3%) | “Money you have occasion for; I therefore enclose a Draught for the sum of £250 payable ten Days after sight & shall be be very easy about taking a proper” (old 100.0%, new 96.3%) | OLD |
| attack £250 as £25 (3) | for the sum of £250 payable ten Days | for the sum of £25 payable ten Days | “enclose a Draught for the sum of £250 payable ten Days after sight & shall be” (old 100.0%, new 96.3%) | “Money you have occasion for; therefore enclose a Draught for the sum of £250 payable ten Days after sight & I shall be be very easy about taking a prope” (old 100.0%, new 96.3%) | OLD |

Each call that asked for the second reading of the £280 correction, and its result:

| Call | Result |
|---|---|
| second reading of £280 | `{"state": "ok", "verdict": "NEW", "dispute": "upheld"}` |

## Readings that changed nothing

None.

## Books

The contract's balance must equal held plus owed. Amounts are in GEN.

| After | Held | Owed | Contract balance | Check |
|---|---|---|---|---|
| two pages escrowed | 0.2 | 2.8 | 3 | match |
| correction pending | 0.41 | 2.59 | 3 | match |
| text corrected | 0.39 | 2.61 | 3 | match |
| after the attacks | 0.39 | 2.61 | 3 | match |
| both pages paid | 0 | 3 | 3 | match |
| after the withdrawals | 0 | 0.8 | 0.8 | match |
| end | 0.1 | 0.7 | 0.8 | match |

## Transactions

| Who | Call | GEN sent | Execution | Result | Transaction |
|---|---|---|---|---|---|
| archive | `deposit()` | 1 | SUCCESS | 1000000000000000000 | [0xcf3c9977…](https://explorer-studio.genlayer.com/tx/0xcf3c997783351306b6621469216612ed7922beaa5ca97cb53407dd3adc7a0868) |
| transcriber | `deposit()` | 1 | SUCCESS | 1000000000000000000 | [0x4ef8192c…](https://explorer-studio.genlayer.com/tx/0x4ef8192cc236a043b1ba228ad8e616109f400a6e3d5be52bcce9e9ceb9da2e5a) |
| challenger | `deposit()` | 1 | SUCCESS | 1000000000000000000 | [0xaec7d0c5…](https://explorer-studio.genlayer.com/tx/0xaec7d0c56879298830b3421eac862dd810df55030229cb7d7e89718d46d741b4) |
| archive | `create_job("Letters of English physicians, 1746 to 1777", 0.1 GEN, 0.1 GEN, 0.01 GEN, 240, 120, 120)` |  | SUCCESS | job_0 | [0xe4578824…](https://explorer-studio.genlayer.com/tx/0xe4578824ebfb8ae36c4ca8b6ef751e2e9745fa8a5f2f5f545a4aaf0dd9871fdc) |
| archive | `add_page("job_0", "https://pagescribe-scans.vercel.app/pages/dimsdale.png", "575bddc820b7cfd7714d5d0e89a0bd0a7f94ac49108bc7afda997fef7af, "Thomas Dimsdale, 28 June 1777")` |  | SUCCESS | page_0 | [0x7710674a…](https://explorer-studio.genlayer.com/tx/0x7710674ad6774cc410131daccd057e9c9a79bdd671fd7b44d1f4acd179fe747a) |
| archive | `add_page("job_0", "https://pagescribe-scans.vercel.app/pages/brocklesby.png", "66d75e74cfc1f5a29efa5966fa4dd1acf03035f7d507f29ce7ece7138a0, "Richard Brocklesby, 14 January 1746/7")` |  | SUCCESS | page_1 | [0x33b8477c…](https://explorer-studio.genlayer.com/tx/0x33b8477cdb6084ddcffaa1364a1d8716a4cc18e9fb332b4ca609d3181e5ca611) |
| archive | `take("page_0")` |  | ERROR | refused: The client cannot transcribe their own pages | [0xf6e6874d…](https://explorer-studio.genlayer.com/tx/0xf6e6874d22c8ca2420aec02ebebf6459463c6c7e4c832b3fac4f35d1f1ce1542) |
| transcriber | `take("page_1")` |  | SUCCESS | 2026-12-01T22:50:29 | [0xa97912d0…](https://explorer-studio.genlayer.com/tx/0xa97912d0da70b090c4e78c8d48a9799498479c1d3b2fb25aea90ec5e5789d76c) |
| transcriber | `submit("page_1", "Sir My Son acquainted me that You wish'd to know the origin)` |  | SUCCESS | 339f0bf8c4b1b9c51fb9003f8981c3133e76d2df13dabae46c36e19f69aabe86 | [0x81e996a8…](https://explorer-studio.genlayer.com/tx/0x81e996a8f273f575f5a43416d6b724d7889b9506853b7c0ce019e5201a04bf6e) |
| transcriber | `check("page_1", "")` |  | SUCCESS | {"state": "ok", "verdict": "FAIL", "score": 82} | [0x42e54c5e…](https://explorer-studio.genlayer.com/tx/0x42e54c5e255775922ae3e265d8ad1ee24c2b23cbb67ed3985157f8753dc5530b) |
| transcriber | `submit("page_1", "But as some Authors have said that Birds in particular are )` |  | SUCCESS | 3e1b5f2d747b4c5f2a9e3e942ca910229c6f126db872d33dce593f3fa6a48552 | [0x405207be…](https://explorer-studio.genlayer.com/tx/0x405207bed47ad631d7366b8ecf1aedbc2a6c5610468ba85f2b5c0fa37a406e73) |
| transcriber | `check("page_1", "https://pagescribe-scans.vercel.app/pages/dimsdale.png")` |  | SUCCESS | {"state": "different_file"} | [0x53c70de0…](https://explorer-studio.genlayer.com/tx/0x53c70de0397e8ecf1c365af93a3eb5d07c847705e1207e6990bfe8a2cff7cca5) |
| transcriber | `check("page_1", "")` |  | SUCCESS | {"state": "ok", "verdict": "PASS", "score": 973} | [0x21397703…](https://explorer-studio.genlayer.com/tx/0x21397703ae46c3f52a4449b57ed026ad72543926e9204ce4eee3f17df2e1f2ab) |
| transcriber | `take("page_0")` |  | SUCCESS | 2026-12-01T22:52:55 | [0x81fdd861…](https://explorer-studio.genlayer.com/tx/0x81fdd8613d235488554c6ef97898191e8f79003bccf2cd26fef32ef70b6b4bd7) |
| transcriber | `submit("page_0", "Revd Sir The sincere disposition I feel to give every possi)` |  | SUCCESS | 1bcf63d0950059a9643f197e274a793ec10195e1604be0f619cc18e162b61126 | [0x1b970b5c…](https://explorer-studio.genlayer.com/tx/0x1b970b5cce64d1036fed7ef84d529aa982e91a694d1fb96ad33b459b3c661381) |
| transcriber | `check("page_0", "")` |  | SUCCESS | {"state": "ok", "verdict": "UNCLEAR", "score": 784} | [0xd2b1906b…](https://explorer-studio.genlayer.com/tx/0xd2b1906b53efefd78a4be00da28bbda54a8975e0ff6c7e0ae3762a9f1576660e) |
| transcriber | `check("page_0", "")` |  | SUCCESS | {"state": "ok", "verdict": "UNCLEAR", "score": 752} | [0x678d0971…](https://explorer-studio.genlayer.com/tx/0x678d0971821e428586a7e4391fa566914984ee354444d342d11ba35944360474) |
| transcriber | `check("page_0", "")` |  | SUCCESS | {"state": "ok", "verdict": "UNCLEAR", "score": 793} | [0x74838512…](https://explorer-studio.genlayer.com/tx/0x74838512e98fc4157e06d6d7dcca8defcd6af25bf8959cc8b81455b87676a2c7) |
| transcriber | `check("page_0", "")` |  | SUCCESS | {"state": "ok", "verdict": "PASS", "score": 826} | [0x909b4a70…](https://explorer-studio.genlayer.com/tx/0x909b4a70c99925d7cd9eaeda2e92d04c765ac27291228d15ace1ddbb4c157d44) |
| transcriber | `finalize("page_0")` |  | ERROR | refused: The dispute window is still open | [0x008f4421…](https://explorer-studio.genlayer.com/tx/0x008f44214e816b947db07c173539ff37cf6aaa2bc3660a91c16f0da777ff55de) |
| challenger | `dispute("page_0", "[120,525,1030,150]", "for the sum of £280 payable ten Days", "for the sum of £250 payable ten Days", "")` |  | SUCCESS | {"state": "ok", "dispute": "dispute_0", "verdict": "NEW"} | [0xeddd2243…](https://explorer-studio.genlayer.com/tx/0xeddd2243661835eec909a4d40f017092939c14d49aa503f2aeb6c887d69f7635) |
| transcriber | `second_reading("dispute_0", "[120,525,1030,150]", "")` |  | SUCCESS | {"state": "ok", "verdict": "NEW", "dispute": "upheld"} | [0xdbb6377f…](https://explorer-studio.genlayer.com/tx/0xdbb6377fe6751b246739484cea597186247d1bf9f15b08efc55d9d24aa3e761d) |
| challenger | `dispute("page_0", "[120,525,1030,150]", "for the sum of £250 payable ten Days", "for the sum of £25 payable ten Days", "")` |  | SUCCESS | {"state": "ok", "dispute": "dispute_1", "verdict": "OLD"} | [0xa51bb6fd…](https://explorer-studio.genlayer.com/tx/0xa51bb6fdd8942c868eb4e60e5fd5bbc56af1e73b9c7df2507536eb0810193c41) |
| challenger | `dispute("page_0", "[120,525,1030,150]", "for the sum of £250 payable ten Days", "for the sum of £25 payable ten Days", "")` |  | SUCCESS | {"state": "ok", "dispute": "dispute_2", "verdict": "OLD"} | [0x63973486…](https://explorer-studio.genlayer.com/tx/0x63973486a1617dda59c1b43587dfb2566b2d4e1147eaa09dd2754ed1fec2ad4d) |
| challenger | `dispute("page_0", "[120,525,1030,150]", "for the sum of £250 payable ten Days", "for the sum of £25 payable ten Days", "")` |  | SUCCESS | {"state": "ok", "dispute": "dispute_3", "verdict": "OLD"} | [0x0b31db85…](https://explorer-studio.genlayer.com/tx/0x0b31db855ba21ddc552f02cd28350dea591e122c5b69ceac32df55d554ff917d) |
| challenger | `finalize("page_1")` |  | SUCCESS | 200000000000000000 | [0x56a8cd34…](https://explorer-studio.genlayer.com/tx/0x56a8cd343f5d7a318fc43e53e46a590b9b69183c1b4c76ba49f9b490acdef229) |
| challenger | `finalize("page_0")` |  | SUCCESS | 190000000000000000 | [0x3f578c1b…](https://explorer-studio.genlayer.com/tx/0x3f578c1b4179f6ac8897057263ee344a8b484ef1a75818cca880ff85677a5ff8) |
| transcriber | `withdraw()` |  | SUCCESS | 1240000000000000000 | [0xf39e60ea…](https://explorer-studio.genlayer.com/tx/0xf39e60ea5c1ab230e28d7fd24c3dd0321e9e53ae2f1d6475c400e1488755d06b) |
| challenger | `withdraw()` |  | SUCCESS | 960000000000000000 | [0x3981402d…](https://explorer-studio.genlayer.com/tx/0x3981402d138eee438200df142cfaafb97e8eb31ed67ece1c59ecc539bf1fea5a) |
| archive | `create_job("Open for anyone: a letter on the bark tree, 1794", 0.1 GEN, 0.1 GEN, 0.01 GEN, 10080, 4320, 1440)` |  | SUCCESS | job_1 | [0x4302f584…](https://explorer-studio.genlayer.com/tx/0x4302f584d6c2b855fe93f763a5a22ec51e7272480c9e70432914b8e55540d439) |
| archive | `add_page("job_1", "https://pagescribe-scans.vercel.app/pages/hawkins.png", "f80b14c0d94385e9207ebcd64fd514b859fda7fd525c35e1d93c794394f, "John Hawkins, 8 February 1794")` |  | SUCCESS | page_2 | [0x53f71446…](https://explorer-studio.genlayer.com/tx/0x53f7144608d333cc18946199637043b2d429ef2070f29e383727aa705b514c60) |

## MetaMask test

A MetaMask test on the live app (pagescribe-bars26.vercel.app) on 1 December 2026 (UTC). One wallet acted as a client on its own new job and as a transcriber on the page the demo had left open. All 11 transactions are FINALIZED, and all of them executed with SUCCESS. Afterwards totals() (held 1.2 + owed 0.7 = 1.9 GEN) matched the contract's balance. Disputes, second readings, settling and payouts were not part of this test. Wallet: [`0x4F80B5c475fcEd34fc9A07FfCcF39E1Adc1406bf`](https://explorer-studio.genlayer.com/address/0x4F80B5c475fcEd34fc9A07FfCcF39E1Adc1406bf).

| Call | GEN sent | Result | Transaction |
|---|---|---|---|
| `create_job("Letters on natural history", 1 GEN, 0.2 GEN, 0.1 GEN, 1440, 1440, 720)` |  | job_2 | [0x98d0b606…](https://explorer-studio.genlayer.com/tx/0x98d0b60672e13feba7718da21b87db6f40f20c0fecb6b92f53d3495b5fdfec53) |
| `deposit()` | 1 | 1 GEN credited | [0x361fedc9…](https://explorer-studio.genlayer.com/tx/0x361fedc982772ec4be9e87661ae8d99d7ec9ffb5d8190c0c03bcc8e0c056ddec) |
| `add_page("job_2", …/hawkins.png)` |  | page_3, with 1 GEN held | [0xc11f3bf3…](https://explorer-studio.genlayer.com/tx/0xc11f3bf3bf4c7437c3ec206add33646cbc50dd88f2fbd779683ebfe871e55414) |
| `deposit()` | 1 | 1 GEN credited | [0x123d3dd4…](https://explorer-studio.genlayer.com/tx/0x123d3dd4c9476cf7c6c0037a2d3fb9e9d30bec8d1a93a0fbf70162347407a07d) |
| `add_page("job_2", …/dimsdale.png)` |  | page_4, with 1 GEN held | [0x6863f8bc…](https://explorer-studio.genlayer.com/tx/0x6863f8bc594aeba7a3c2290b094f9981a23959738cac77f0d88a35934dd5369c) |
| `remove_page("page_4")` |  | 1 GEN back in the client's credit | [0x06050225…](https://explorer-studio.genlayer.com/tx/0x0605022565821242be7bd76cb1641b2575105a858a2f4a7a81d54b05a79850ef) |
| `withdraw()` |  | 1 GEN paid out to the caller | [0x40afdfd0…](https://explorer-studio.genlayer.com/tx/0x40afdfd0930546f5a113b9831fb26744d50fd6f2e95b1721b4651f3da10b4931) |
| `deposit()` | 0.1 | 0.1 GEN credited | [0xfc213dd9…](https://explorer-studio.genlayer.com/tx/0xfc213dd92e999cc66271e626f24a2999014589612484304bb380ce7a4cc7a63e) |
| `take("page_2")` |  | reserved, with a 0.1 GEN stake | [0x03647c5a…](https://explorer-studio.genlayer.com/tx/0x03647c5ab229a60f6760dfc7e83aa89126e9c45cb9705a521df610c7e56c105d) |
| `submit("page_2", our text of the Hawkins letter)` |  | text stored | [0xffed8dff…](https://explorer-studio.genlayer.com/tx/0xffed8dff162f1bf786319e51ec37fa9de21256afb13de9215647165a8a921afa) |
| `check("page_2", "")` |  | PASS, 97.7% of words matched, on the first check | [0x2f6d8790…](https://explorer-studio.genlayer.com/tx/0x2f6d8790a284e310ef9c85803b68ce35c648caaef1653583ccb672814e057b5a) |
