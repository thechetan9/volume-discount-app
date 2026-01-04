import type {
  RunInput,
  CartLinesDiscountsGenerateRunResult,
} from "../generated/api";
import { ProductDiscountSelectionStrategy } from "../generated/api";

/**
 * Configuration stored in shop metafield (volume_discount.rules)
 * Matches the format saved by the admin UI
 */
interface Configuration {
  products: string[];    // Product GIDs selected in admin UI
  minQty: number;        // Minimum quantity (default: 2)
  percentOff: number;    // Discount percentage (1-80)
}

const EMPTY_RESULT: CartLinesDiscountsGenerateRunResult = {
  operations: [],
};

/**
 * Volume Discount Function
 * Applies a percentage discount when customer buys X or more of eligible products
 *
 * Uses the unified Discount Function API with operations/productDiscountsAdd
 * Products are eligible if their ID is in the configured productIds list
 */
export function run(input: RunInput): CartLinesDiscountsGenerateRunResult {
  // Parse configuration from shop metafield (volume_discount.rules)
  const configValue = input?.shop?.metafield?.value;

  if (!configValue) {
    return EMPTY_RESULT;
  }

  let configuration: Configuration;
  try {
    configuration = JSON.parse(configValue);
  } catch {
    console.error("Failed to parse configuration");
    return EMPTY_RESULT;
  }

  const { products, minQty, percentOff } = configuration;

  // Validate configuration
  if (!minQty || minQty < 1 || !percentOff || percentOff <= 0 || percentOff > 100) {
    console.error("Invalid configuration:", configuration);
    return EMPTY_RESULT;
  }

  // If no products configured, no discount applies
  if (!products || products.length === 0) {
    return EMPTY_RESULT;
  }

  // Create a Set of product IDs for fast lookup
  const eligibleProductIds = new Set(products);

  // Find cart lines with products that are in the configured list and meet quantity threshold
  const qualifyingTargets: Array<{ cartLine: { id: string } }> = [];

  for (const line of input.cart.lines) {
    if (line.merchandise.__typename !== "ProductVariant") {
      continue;
    }
    const productId = line.merchandise.product.id;
    if (eligibleProductIds.has(productId) && line.quantity >= minQty) {
      qualifyingTargets.push({
        cartLine: {
          id: line.id,
        },
      });
    }
  }

  if (qualifyingTargets.length === 0) {
    return EMPTY_RESULT;
  }

  // Return the discount using the unified API format
  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates: [
            {
              message: `Buy ${minQty}+, get ${percentOff}% off`,
              targets: qualifyingTargets,
              value: {
                percentage: {
                  value: percentOff.toString(),
                },
              },
            },
          ],
          selectionStrategy: ProductDiscountSelectionStrategy.First,
        },
      },
    ],
  };
}
