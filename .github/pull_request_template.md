## Summary

<!-- Use canonical terms from GLOSSARY.md. Skip preambles; show the smallest high-signal visual (file tree, component/call tree, diff sketch, or Mermaid diagram). -->

```text
<!-- file tree / call tree / diff sketch -->
```

Closes #

## Evidence

<!-- S-tier: mobile (390x844) & desktop (1440x900) proof screenshots. A-tier: exact Before/After test, verify, and cold review output. -->

- **Before:** <!-- failing test / missing check / prior screenshot -->
- **After:** <!-- passing test / `npm run verify` / updated screenshot -->
- **Checks:** `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run build`
- **Cold Review:** `$code-review` (Standards + Spec) — findings resolved

## Merge Danger

**Door:** Two-way <!-- One-way (DB migration / irreversible contract) or Two-way (cheap to revert) -->

<!-- Brief rollback note if needed. -->

**Blast Radius:** Low <!-- One word: Low | Medium | High -->

<!-- Potential ramifications: layout shift, auth/privacy boundary, mobile responsiveness, CI/DB impact, etc. -->

### Promotion Checklist (if `staging` → `master`)
- [ ] Verified live on Staging (`https://fragaddict-git-staging-kxnn02s-projects.vercel.app`)
- [ ] Any new Staging env vars (AI keys, OAuth, R2, etc.) are also set in Vercel **Production** (or intentionally deferred)
- [ ] Any `src/db/schema.ts` change has a committed Drizzle SQL migration (`npm run db:generate`)
