---
title: Commands
description: Administrative commands for the API container.
---

Run commands inside the API container:

```bash
docker compose exec api relorum <command>
```

| Command | What it does |
| --- | --- |
| `reset-password <email>` | Gives the account a new random password and prints it. For instances without email. |
| `verify-email <email>` | Marks the account's address as verified, so it can sign in without the emailed code. |
| `send-test-email <email>` | Sends a test email and prints the mail server's reply if it fails. |
| `set-owner <email>` | Makes this account the instance's owner (the previous owner becomes a member). |
| `import-places <country>` | Downloads and loads a country's [place data](../place-data/), e.g. `pl`. |
| `remove-places <country>` | Deletes a country's place data. |
| `migrate` | Applies database changes and exits. The API also does this on every start. |
| `version` | Prints the version. |
| `help` | Lists the commands. |
