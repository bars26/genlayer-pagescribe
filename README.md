# PageScribe

**Escrowed pay for transcriptions of manuscript pages. GenLayer validators read the scan without seeing the submitted
text, code compares the two, and anyone else can correct a fragment before the transcriber is paid.**

**Try it:** [pagescribe-bars26.vercel.app](https://pagescribe-bars26.vercel.app) (GenLayer Studio, test GEN only)

Archives have far more scanned handwriting than they can transcribe. A person or an AI can now produce a fluent text
quickly, so the hard part is knowing whether it matches the page. Paying for it on trust puts all the risk on the client.
Leaving the client to judge the work puts it on the transcriber. PageScribe settles both against the scan itself, and it
does not matter who or what wrote the text.

1. **A client creates a job** with fixed terms and adds pages. Each page's pay is escrowed, and its scan is pinned by
   SHA-256. Any address that serves the same bytes will do, so nobody can swap the scan, and a client cannot block a
   check by taking their own copy offline.
2. **A transcriber reserves a page** with a stake. Nobody else can submit a text for it until the deadline, so copying a
   published text earns nothing.
3. **Page check.** Validators ask their models to read the scan. The submitted text is not in the prompt, so it cannot
   give the model instructions. The contract draws a six-digit number above every image. An answer that does not start
   with that number (one wrong digit is allowed) does not count
   ([why](#answers-from-models-that-did-not-see-the-image)). Code scores the words: 80% or more passes, under 70%
   fails, and anything between is unclear and can be checked again. This is a **coarse filter** for padded, partial and
   unrelated texts. It does not catch a single wrong digit in the text.
4. **Corrections.** Until a page that passed is paid out, anyone but the transcriber can stake GEN on a claim:
   *the text says X here, but the scan says Y*. The contract cuts that part out of the pinned scan **twice**, with a
   narrow and a wide margin. Each validator reads both cut-outs, and code decides which fragment each reading is closer
   to. **A side wins only if both readings agree.** Otherwise nothing moves.
5. **One second reading.** If the correction wins, the transcriber can ask once for another reading, in a box they draw
   themselves. Only a ruling for their text overturns the correction.
6. **Payout.** Each correction that stands changes the text and pays its challenger from the money behind the page. Once
   the dispute window is over, anyone can finalize the page, and the transcriber gets what is left.

## Live run

Contract on GenLayer Studio:
[`0xa7977ab911600cfCd733B6f220800D7f443D40bE`](https://explorer-studio.genlayer.com/address/0xa7977ab911600cfCd733B6f220800D7f443D40bE).
Its deployed code is identical to [`contracts/page_scribe.py`](contracts/page_scribe.py). We ran it on 1 December 2026
with throwaway accounts and test GEN. Every contract call the script recorded is in [docs/REPRODUCTION.md](docs/REPRODUCTION.md).

| Step | Result |
|---|---|
| The client tries to reserve their own page | Refused |
| A transcription of another letter is submitted for the Brocklesby page | FAIL, 8.2% |
| The check is pointed at another scan | Not read: different file |
| Our careful text of the Brocklesby page | PASS, 97.3% |
| Our text of the Dimsdale page, with £250 changed to **£280** on purpose | UNCLEAR (78.4%, 75.2%, 79.3%), then PASS (82.6%) |
| The page is finalized too early | Refused |
| A challenger corrects £280 to £250 | The correction wins |
| The transcriber asks for the second reading | The correction stands, and the text now says £250 |
| The challenger claims the scan says **£25**, three times | Rejected each time, with a higher stake each time |
| Payout | 0.20 GEN for the Brocklesby page. 0.19 GEN for the Dimsdale page, after the correction |
| Withdrawals | 1.24 GEN (transcriber) and 0.96 GEN (challenger), which leaves both with no credit |

The contract's balance matched its books at all 7 checks. A third page, by John Hawkins, was left open for anyone to
reserve. It was used in the MetaMask test below. No model reading in this run came back "not seen" or without agreement. "Not seen" did happen in run 3, and
one good run does not rule out either.

The £280 text passed, as planned: the page check is too coarse to catch one wrong digit, so corrections exist. The three
UNCLEAR results were not planned. Our script stopped after the third one because it made at most 3 checks per
submission. We raised that to the contract's own limit of 5 and resumed the same run. We did not change the contract.

**MetaMask test.** We also tested the live app with MetaMask ([record](docs/ui-test.json)). One wallet created a job
and added two pages, then removed one and withdrew its 1 GEN. The other, `page_3`, is still open for anyone to reserve.
The same wallet then reserved the Hawkins page from the demo and submitted our text. It passed the first check with
97.7%. All 11 transactions succeeded, and the books matched the contract's balance afterwards. Disputes, second
readings and payouts have run live only from the script, not through MetaMask. Three calls have run only in the
direct-mode tests: `settle` (applies a correction when no second reading was requested), `release` and `close_job`.

Of our four scripted runs, only this one used the final contract. The three earlier ones used older versions, and their
records are in [docs/](docs): [run 1](docs/demo-run-1-short-periods.json) stopped because of the problem described in
[Why periods are minimums](#why-periods-are-minimums), [run 2](docs/demo-run-2-no-check-number.json) had no number on the
images, and [run 3](docs/demo-run-3-exact-number.json) needed the exact number. In runs 2 and 3, none of the six £25
claims won: four were rejected, and two were unclear.

## Why GenLayer

- **The question is about an image.** No oracle publishes what an 18th-century letter says. Validators have to read it.
- **Models misread, and some calls do not see the image at all.** In several of our test runs, a leader's model read
  "£250" as "£25" in one of the cut-outs. Both readings must agree, and validators using different models must reach
  the same verdict before GEN moves. This makes a wrong ruling less likely, not impossible.
- **The model only transcribes.** It never sees either side's text or decides who is right. Scores, verdicts, stakes
  and payments are all computed in code.

## Who can do what

| Rule | Why | Test |
|---|---|---|
| The submitted text is never in the model's prompt | A text cannot give the model instructions | `test_the_submitted_text_never_reaches_the_model` |
| The validators' page reading is never published | It would be a free transcription | `test_the_page_reading_is_never_published` |
| Scans are pinned by SHA-256, and any mirror of the same bytes works | Nobody can swap a scan, or block checks by taking one copy offline | `test_an_unavailable_or_swapped_scan_changes_nothing`, `test_a_client_cannot_withhold_the_scan_because_a_mirror_will_do`, `test_a_mirror_cannot_serve_another_scan` |
| A reserved page belongs to one transcriber until the deadline, and each wallet can reserve 3 pages per job | Copying pays nothing, and one wallet cannot block a whole job | `test_only_the_transcriber_submits_and_only_in_time`, `test_the_client_cannot_take_and_three_pages_is_the_limit` |
| Before the deadline, only the transcriber can use a reservation's 5 checks | Nobody else can use them up | `test_nobody_else_can_use_up_the_checks` |
| If a check was unclear, or the scan stayed unreadable for a day, the stake goes back to the transcriber | Bad luck and bad hosting do not cost the stake | `test_an_unclear_check_returns_the_stake`, `test_an_unreadable_scan_never_costs_the_transcriber` |
| A dispute quotes the same words on both sides of the change, and the new quote must not be elsewhere in the text | A different place on the page, or a line cut short, cannot prove a correction | `test_another_place_on_the_page_cannot_prove_a_correction`, `test_a_cut_short_reading_cannot_be_claimed` |
| The contract cuts out the box itself, adds margins and limits its height | The image cannot be cut tight around one word | `test_a_cut_out_is_a_scan_with_a_margin`, `test_boxes_must_fit_the_page` |
| A side wins only if the narrow and wide readings agree | One odd reading moves no GEN | `test_a_side_wins_only_if_both_readings_agree`, `test_one_odd_reading_moves_no_money` |
| An answer counts only if it starts with the number drawn on the image, with at most one wrong digit. A model gets two looks, and a dispute needs the number from both readings. Without it, nothing changes: no check, second reading or stake is used | A model call that did not see the scan cannot fail a good text, waste a second reading or move a stake. A model that saw it is not thrown out for one misread digit | `test_one_misread_digit_still_counts_but_two_do_not`, `test_an_unseen_picture_gets_exactly_one_more_look`, `test_the_check_number_is_read_strictly`, `test_a_blind_model_cannot_fail_an_honest_text`, `test_after_the_deadline_a_blind_model_cannot_cost_the_stake`, `test_a_blind_model_cannot_cost_a_challenger_or_use_up_a_second_reading`, `test_one_blind_answer_out_of_two_is_enough_to_stop`, `test_blind_validators_do_not_confirm_what_others_saw` |
| Each failed try at the same correction raises its stake, up to 5 times the fee, but never blocks another try | Repeating a bad claim costs more, and nobody can block a correct one | `test_repeating_a_failed_correction_costs_more_each_time_but_never_blocks_it` |
| Words marked `[?]` cannot be disputed. At most 1 word in 20 can be marked (2 on a short page) | Transcribers can be honest about doubt without marking everything | `test_marked_words_cannot_be_disputed_but_their_neighbours_can`, `test_bad_texts_are_refused` |
| After a pending dispute ends, other challengers get at least one more contest period | One dispute cannot use up everyone's time | `test_finalize_waits_for_a_pending_dispute_and_others_get_time` |
| Periods last at least 2 hours. When one ends, the page can be paid out or the correction applied, but disputes and second readings are accepted until someone does that | A result that waits in the network's queue does not use up the other side's chance to answer by itself (see below) | `test_a_late_page_check_cannot_skip_disputes`, `test_a_late_ruling_cannot_skip_the_second_reading`, `test_settling_waits_for_the_whole_period`, `test_bad_terms_are_refused` |
| No call that needs a model carries GEN. Stakes come from deposited credit, and only `withdraw()` sends GEN, to its caller | A failed reading cannot trap GEN | `test_deposit_and_withdraw` |
| The contract's balance equals `held + owed` from `totals()` | Anyone can check the books | The test helper checks this after every successful call |
| Lists return at most 25 items per call | Reads stay small as the contract grows | `test_lists_are_paged` |

When validators disagree, a verdict needs a majority whose own readings give the same one. A validator can also accept
a leader's UNCLEAR, which moves no GEN, if its own scores are within 10 percentage points.

### Why periods are minimums

A contract on GenLayer sees the time a transaction was **sent**, not when it was decided. In our first full demo, a
dispute waited in Studio's queue for 37 minutes. Its 30-minute second-reading period was over before the ruling existed,
so the contract refused the transcriber's answer. A page check delayed like that could also have used up a page's
dispute window. We stopped the demo ([its record](docs/demo-run-1-short-periods.json)) and changed the rule. A period's
end now only lets someone finalize or settle. It no longer closes disputes or second readings, and every period lasts
at least 2 hours.

### Answers from models that did not see the image

Some model calls on Studio answer without seeing the image. In our second full demo
([its record](docs/demo-run-2-no-check-number.json)), the model leading one ruling answered that it could not view
images. Its result, UNCLEAR, was accepted because two other validators agreed. No GEN moved. In a page check, though, a
group like that could have failed a good text, and in a second reading it could have used up the transcriber's only
answer.

The contract now draws a six-digit number in a white strip above each image. The number comes from the scan's SHA-256
and is never in the prompt. If an answer does not start with it, the model gets one more look at the same image. If the
second answer does not start with it either, the validator reports that the model did not see the image. That result
never counts as agreement with a reading. If it wins the round, nothing changes and the call can be sent again. The
number shows that the model saw the strip, not that it read the handwriting correctly.

Our third demo ([its record](docs/demo-run-3-exact-number.json)) asked for the exact number, and 7 calls came back "not
seen". We then recorded how the raw answers of the leaders in 10 calls to a small test contract began. Each was shown the
same four images. Two things stood out:

- **Models that saw the image often misread one digit.** On the full page, 6 of the 10 leaders read 320759 as 320753,
  and all 10 went on to transcribe the handwriting. So one of the six digits may now differ. A random guess gets that
  close about once in 16,000 times. The digits are also larger and further apart.
- **Some calls miss the image.** One model missed a cut-out, then read the same kind of cut-out in later calls. So a
  model gets a second look. Only the number decides whether it does, never the transcription. Another model read all 4
  full pages it was shown but none of the 12 cut-outs, so a second look does not help there. Making the cut-outs
  square did not help either.

With the larger digits, we repeated the test in 22 more calls. All 30 full-page answers started with the exact number.
Of the 58 cut-out answers, 46 did, 11 had no number and 1 had more than one wrong digit. These calls compared images
only. They did not run the contract's rules.

## Scans

The contract cuts images itself, so it reads only the simplest PNG: 8-bit grey, not interlaced, filter 0 on every row,
up to 4 MB and 4 million pixels. Image tools rarely write that format. The **Add a page** form converts any image your
browser can open, scales it down if needed and fills in its SHA-256. The image stays in your browser. Save the result
and host it at a public `https://` address. Only host scans you have the right to publish.

The app shows a scan only after its bytes match the SHA-256 in the contract. If a scan is on a host other than the demo
one, the app asks before contacting it.

## Run it

```bash
python3.12 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
genvm-lint check contracts/page_scribe.py
python -m pytest tests/direct -q        # direct-mode tests; web and model answers are mocked
npm install                             # for the scripts below
node scripts/deploy.mjs                 # deploys to GenLayer Studio and prints the address
node scripts/verify-code.mjs <address>  # compares the deployed code with the contract file
node scripts/demo.mjs <address>         # the live run; move docs/demo-run.json away first. Takes at least 2 hours
node scripts/reproduction.mjs           # writes docs/REPRODUCTION.md from docs/demo-run.json
cd frontend && npm install && npm test  # checks the browser's PNG writer (Node 22.18+ and python3)
npm run dev                             # the app; set NEXT_PUBLIC_STUDIO_CONTRACT to use your own contract
```

The demo creates throwaway keys and keeps them outside the repository. If a step is interrupted after it may have sent a
transaction, the script stops instead of sending it again.

## Limits

- **A pass is not proof of accuracy.** In our trials, some texts with 1 word in 10 replaced still passed the page check.
  Smaller errors are found only if someone disputes them.
- **Readings can be wrong.** A ruling on an ambiguous spot can depend on which model leads the round. Two readings and
  validator agreement lower that risk but do not remove it.
- **A reading can take several tries.** If many of a round's model calls miss the image, or misread two or more digits
  of the number, the result may be "not seen" or no agreement. Nothing changes, but the caller pays the network fee
  again.
- **A good text can be unclear again and again.** In our demos, the same text of one letter, with one wrong word,
  scored between 75% and 86%, and passes need 80%. In the last demo it was unclear three times and passed on the
  fourth check. Each reservation gets 5 checks. If none passes but one was unclear, the stake
  comes back, but the transcriber is not paid.
- **Testing is narrow:** three English letters from the 18th century, all from one collection. We compared them with our
  own readings, not an archive's published transcriptions. Printed pages, other languages and other collections are
  untested.
- **A submitted text is public at once,** even if it does not pass.
- **Unclear checks return the stake,** so someone can hold a page until its deadline for only transaction fees. The
  3-page limit is per wallet, so it does not stop someone with many wallets.
- **Disputes ignore** punctuation, capitals and spacing. They may not cover some missing passages.
- **A long enough queue delay can still cost someone their chance to answer.** If a result is delayed longer than its
  period, a payout or settlement sent earlier can run right after it, before the other side can answer. The 2-hour
  minimum makes this less likely; longer periods make it less likely still. Time to transcribe also starts when the
  reservation is sent, and it does remain a hard deadline.
- **Someone has to keep the scan online.** If nobody serves the exact file, nothing can be checked or disputed.
- **GenLayer Studio only.** The contract has code for Bradbury testnet, but we have not tested it there. Studio can be
  slow: the longest wait we measured was 37 minutes.

## Credits

The three demo letters come from [Wellcome Collection](https://wellcomecollection.org), which marks them with the Public
Domain Mark: [Richard Brocklesby, 1746/7](https://wellcomecollection.org/works/en6272rk),
[John Hawkins, 1794 (reproduction)](https://wellcomecollection.org/works/c4mxcczt) and
[Thomas Dimsdale, 1777](https://wellcomecollection.org/works/bv28mhhh). We scaled them down, converted them to grey and
host our own copies. PageScribe is not affiliated with or endorsed by Wellcome Collection.

MIT licensed, see [LICENSE](LICENSE). The licence does not cover the scans.
