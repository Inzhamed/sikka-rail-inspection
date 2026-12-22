# 0006. Host for free, and make the site work while the API sleeps

Status: accepted, 2026-12-22

## Context

The project has no budget. Free API hosting sleeps when unused and can take a minute to wake, while a visitor decides in seconds.

## Decision

Publish the website on GitHub Pages, the API on Render and the data on MongoDB Atlas. Ship recorded results of the eight sample photos and a copy of the sample records with the website, labelled as stored, and switch to live data when the API answers.

## Other options

- **A small paid server.** Simplest to run, a few euros a month.
- **Keep the API awake with a ping.** Uses the monthly free hours, and still fails on the first visit after a restart.

## Consequences

- The first visit never starts with a spinner.
- Stored results must be regenerated when the model changes: `backend/scripts/make_samples.py`, checked by a golden test.
