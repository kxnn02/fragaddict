# Drop-In Local PH Fragrances (`data/raw-local/`)

Drop any `.csv` file here for Shopee / TikTok-only Philippine fragrance houses (e.g., *Enzo Scents, Cotidiano, Elnaris, Overdose MNL, Florence, Zenin, Alexander Fragrance*) and run:

```bash
npm run catalog:build
```

### Expected CSV Columns

```csv
house,origin_tier,name,concentration,php_price,price_tier,top_notes,heart_notes,base_notes,description,inspired_by
Enzo Scents,Filipino Inspired-By,Bianco Latte Inspired,Extrait,399,₱,Caramel,Honey; Coumarin,Vanilla; White Musk,"Sweet lactonic caramel-vanilla gourmand inspired by Giardini di Toscana Bianco Latte.",Bianco Latte
```

- `house` and `name` are required.
- `origin_tier` defaults to `Filipino Inspired-By` (or `Filipino Artisan`).
- `php_price` automatically computes `price_tier` (`₱` < ₱1,000, `₱₱` ₱1,000–₱3,000, `₱₱₱` ₱3,000–₱8,000, `₱₱₱₱` ₱8,000+).
- `inspired_by` (optional) automatically links to matching Global originals in the catalog.
