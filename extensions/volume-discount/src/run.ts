import type {
  RunInput,
  FunctionRunResult,
  CartLine,
  Discount,
  Target,
} from "../generated/api";
import { DiscountApplicationStrategy } from "../generated/api";

const EMPTY_DISCOUNT: FunctionRunResult = {
  discountApplicationStrategy: DiscountApplicationStrategy.First,
  discounts: [],
};

/**
 * Configuration stored in metafield
 * Now includes productIds array from the admin UI
 */
interface Configuration {
  quantity: number;
  percentage: number;
  productIds?: string[]; // Product GIDs selected in admin UI
}

/**
 * Volume Discount Function
 * Applies a percentage discount when customer buys X or more of eligible products
 *
 * Products are eligible if their ID is in the configured productIds list
 */
export function run(input: RunInput): FunctionRunResult {
  // Parse configuration from metafield
  const configValue = input?.discountNode?.metafield?.value;

  if (!configValue) {
    return EMPTY_DISCOUNT;
  }

  let configuration: Configuration;
  try {
    configuration = JSON.parse(configValue);
  } catch {
    console.error("Failed to parse configuration");
    return EMPTY_DISCOUNT;
  }

  const { quantity: minQuantity, percentage, productIds } = configuration;

  // Validate configuration
  if (!minQuantity || minQuantity < 1 || !percentage || percentage <= 0 || percentage > 100) {
    console.error("Invalid configuration:", configuration);
    return EMPTY_DISCOUNT;
  }

  // If no product IDs configured, no discount applies
  if (!productIds || productIds.length === 0) {
    return EMPTY_DISCOUNT;
  }

  // Create a Set of product IDs for fast lookup
  const eligibleProductIds = new Set(productIds);

  // Find cart lines with products that are in the configured list
  const eligibleLines = input.cart.lines.filter((line): line is CartLine & {
    merchandise: { __typename: "ProductVariant"; product: { id: string } }
  } => {
    if (line.merchandise.__typename !== "ProductVariant") {
      return false;
    }
    const productId = line.merchandise.product.id;
    return eligibleProductIds.has(productId);
  });

  // Check if any eligible line meets the quantity threshold
  const qualifyingLines = eligibleLines.filter(line => line.quantity >= minQuantity);

  if (qualifyingLines.length === 0) {
    return EMPTY_DISCOUNT;
  }

  // Create discount targets for qualifying lines
  const targets: Target[] = qualifyingLines.map((line) => ({
    cartLine: {
      id: line.id,
    },
  }));

  // Return the discount
  const discount: Discount = {
    message: `Buy ${minQuantity}+, get ${percentage}% off`,
    targets,
    value: {
      percentage: {
        value: percentage.toString(),
      },
    },
  };

  return {
    discountApplicationStrategy: DiscountApplicationStrategy.First,
    discounts: [discount],
  };
}
