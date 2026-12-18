---
title: How syncing works
description: When Relorum reads your banks, and why.
---

PSD2 limits how often an app may read a bank account while you're not
there: four times a day per account at most banks. Reads you start
yourself don't count toward that. Relorum plans around both.

## When banks are read

| Trigger | When | Counts as unattended? |
| --- | --- | --- |
| Background | Every few hours, at most four times a day and at least six hours apart | Yes |
| Opening the app | When you open Relorum or return to it, if the last read is over an hour old | No |
| Sync now | When you press it, at most every five minutes per bank | No |
| Connecting | Right after you connect or renew a bank | No |

Reads you start carry your device's address to the bank, which is how the
bank knows you're present.

If a bank answers that it's had too many requests, Relorum pauses that bank
for six hours.

With `BANK_SYNC_BACKGROUND=off`, only the last three happen: banks are read
when someone uses the app.

## What a sync does

1. Fetches new transactions and current balances for each account.
2. Cleans up merchant names and assigns categories, from rules built into
   Relorum, from [place data](../place-data/) if it's imported, and from
   corrections you've made.
3. Updates recurring payments, tracked items and Home.

## Names, categories and what repeats

- **Categories.** Each payment is matched against a built-in list of
  merchant patterns. When none fits, Relorum reads the payee's name and city
  from the bank text and looks them up in [place data](../place-data/). A
  category you set by hand always wins, and the instance's owner sees
  everyone's corrections as suggestions for the built-in list.
- **Recurring payments.** Payments to the same payee with a steady amount
  and rhythm are grouped into a series. That's how subscriptions, rent,
  loans and salary are spotted and linked to what you track.
- **Things that run out** learn how long they last from your own purchases,
  and the estimate sharpens with each one.
- **Flexible** sets your income schedule against the bills due before
  payday and your usual everyday spending, and shows what's left to spend
  or save.

## When access runs out

A bank connection lasts as long as the bank allows, usually 180 days.
After that, background reads stop until it's renewed. Relorum shows
**Renew** on the bank two weeks ahead; renewing keeps all your history.

## Exchange rates

Daily reference rates come from the European Central Bank and the National
Bank of Poland, fetched three times a day. Transactions convert at the rate
of their own day.
