# U.S. Auto Loan Out-the-Door (OTD) Rules & State Tax Dataset (2026)

Open dataset covering **all 50 U.S. states plus Washington, D.C.** auto sales tax rates, **trade-in sales tax credit rules**, rebate taxability, statutory tax caps, and typical title/registration fees—paired with a zero-dependency TypeScript **Out-the-Door (OTD) price and extra-principal auto loan amortization engine**.

- **Live Interactive Calculator**: [https://carfinancelab.com/](https://carfinancelab.com/)
- **Code License**: MIT (`LICENSE`)
- **Dataset License**: CC BY 4.0 (`DATA_LICENSE`)

---

## Why Trade-In Tax Credit Rules Matter for True OTD Cost

When trading in an existing vehicle toward a new purchase, state tax law creates thousands of dollars in Out-the-Door (OTD) cost differences on the exact same car:

| Trade-In Tax Treatment | Jurisdictions (2026) | How Taxable Price Is Calculated |
| --- | --- | --- |
| **`full_credit`** (44 states) | TX, FL, NY, IL, GA, PA, OH, WA, etc. | `Sales Tax = Rate × (Vehicle Price − Trade-In Value)` |
| **`capped_credit`** (1 state) | **Michigan (MI)** | Trade-in tax credit capped at **$12,000** (`2026` statutory cap) |
| **`no_credit`** (6 jurisdictions) | **CA, DC, HI, OK, OR\*, VA** | Full sales tax applies to the vehicle price before trade-in (\*OR has 0% general sales tax + 0.5% new-vehicle privilege tax) |
| **Statutory Sales Tax Cap** | **South Carolina (SC)** | Infrastructure Maintenance Fee (IMF) capped at **$500** max |

On a `$45,000` vehicle with a `$15,000` trade-in, a Texas buyer (`full_credit`, `6.25%`) saves **$937.50** in upfront sales tax (and avoids financing that tax over 60 months), whereas a California buyer (`no_credit`, ~`8.85%` combined) pays tax on the full `$45,000` purchase price (`$3,982.50` vs. `$1,875.00` in Texas).

---

## Repository Contents

| Path | Description |
| --- | --- |
| `data/us-state-auto-tax-2026.json` | Structured benchmark dataset for all **50 U.S. states + Washington, D.C.** (`state_base_rate_pct`, `avg_combined_rate_pct`, `local_tax_applies`, `trade_in_rule`, `trade_in_cap_usd`, `max_sales_tax_cap_usd`, `rebate_taxable`, `avg_title_reg_fees_usd`, and state-specific tax notes). |
| `src/amortization.ts` | Zero-dependency TypeScript engine for OTD sales tax, trade-in tax savings, fixed-rate monthly payment (`0%` APR safe), full monthly amortization schedules, and recurring or lump-sum extra-principal prepayment savings. |

### Data Schema Example (`data/us-state-auto-tax-2026.json`)

```json
{
  "slug": "california",
  "name": "California",
  "abbr": "CA",
  "region": "West",
  "state_base_rate_pct": 7.25,
  "avg_combined_rate_pct": 8.85,
  "local_tax_applies": true,
  "trade_in_rule": "no_credit",
  "trade_in_cap_usd": null,
  "max_sales_tax_cap_usd": null,
  "rebate_taxable": true,
  "avg_title_reg_fees_usd": 650,
  "special_note": "California does NOT allow a trade-in sales tax credit..."
}
```

---

## Quick Start

Requires **Node.js 22.6+** (or any TypeScript runtime). Zero external npm packages required.

```bash
node src/amortization.ts
```

### Programmatic Usage

```ts
import {
  calculateOtdAndAutoLoan,
  loadUsStateAutoTaxDataset,
} from './src/amortization.ts';

const dataset = loadUsStateAutoTaxDataset();
const texas = dataset.states.find((s) => s.abbr === 'TX')!;

const result = calculateOtdAndAutoLoan({
  state: texas,
  vehiclePriceUsd: 45_000,
  tradeInValueUsd: 15_000,
  tradeInPayoffUsd: 0,
  downPaymentUsd: 5_000,
  docFeeUsd: 399,
  aprPercent: 6.49,
  termMonths: 60,
  extraMonthlyPrincipalUsd: 150, // Optional extra principal prepayment
});

console.log({
  salesTaxDueUsd: result.otd.salesTaxDueUsd,
  tradeInTaxSavingsUsd: result.otd.tradeInTaxSavingsUsd,
  outTheDoorPriceUsd: result.otd.outTheDoorPriceUsd,
  financedPrincipalUsd: result.financedPrincipalUsd,
  monthlyPaymentUsd: result.loan.scheduledMonthlyPaymentUsd,
  actualPayoffMonths: result.loan.actualPayoffMonths,
  interestSavedUsd: result.loan.interestSavedUsd,
});
```

---

## Core Formulas

1. **Out-the-Door (OTD) Price**:
   $$\text{OTD} = (\text{VehiclePrice} - \text{ManufacturerRebate}) + \text{StateLocalSalesTax} + \text{DocFee} + \text{TitleRegFees}$$
2. **Financed Principal**:
   $$P = \max\!\left(0,\ \text{OTD} - \text{DownPayment} - (\text{TradeInValue} - \text{TradeInPayoff})\right)$$
3. **Fixed-Rate Monthly Payment** (monthly rate $r = \text{APR} / 12$, term $n$ months):
   $$M = P \cdot \frac{r(1 + r)^n}{(1 + r)^n - 1}$$

---

## Disclaimer

> This repository is an independent open-data and financial modeling resource maintained by [CarFinanceLab](https://carfinancelab.com/). Local county, city, and transit-district auto sales tax surcharges vary by registration ZIP code and change periodically. Figures are for educational modeling and benchmarking; verify exact tax and fee schedules with your state DMV or Department of Revenue.
