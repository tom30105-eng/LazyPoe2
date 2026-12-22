<script setup lang="ts">
// The sellers of the trade site's exchange: unit price, stock, age and seller. The currency price view and
// Advanced Trading show the same.
import { t } from "../i18n";
import { formatPrice } from "../prices";
import { age, currencyIcon, currencyName } from "../item/listing";
import type { Offer } from "../item/market";

defineProps<{
  offers: Offer[];
  /** The name of what is sold, when the search is for several items. */
  itemName?: (id: string) => string;
}>();
</script>

<template>
  <table class="offers">
    <tr v-for="o in offers" :key="o.id">
      <td class="amount" :title="t('{pay} {currency} for {get}', { pay: o.pay, currency: currencyName(o.currency), get: o.get })">
        {{ formatPrice(o.price) }}
      </td>
      <td class="currency"><img v-if="currencyIcon(o.currency)" :src="currencyIcon(o.currency)" alt="" />{{ currencyName(o.currency) }}</td>
      <td v-if="itemName" class="wanted">{{ itemName(o.item) }}</td>
      <td class="stock" :title="t('In stock')">×{{ o.stock.toLocaleString() }}</td>
      <td class="age">{{ age(o.indexed) }}</td>
      <td class="seller" :title="o.seller">{{ o.seller }}</td>
    </tr>
  </table>
</template>

<style scoped>
.offers { width: 100%; border-collapse: collapse; font-size: 0.85em; }
td { padding: 0.12rem 0.25rem; border-bottom: 1px solid #241f18; color: #c9c2ad; }
.amount { text-align: right; color: #e8e2d0; font-weight: 600; width: 3.5rem; }
.currency { white-space: nowrap; }
.currency img { width: 1.4em; height: 1.4em; vertical-align: middle; margin-right: 0.25rem; }
.stock, .age { color: #8a8170; white-space: nowrap; }
.seller { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #a59e8a; }
.wanted { color: #e8e2d0; }
</style>
