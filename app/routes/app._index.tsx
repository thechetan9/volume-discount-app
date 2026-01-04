import { useEffect, useState, useCallback } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";

// Types for volume discount configuration stored in shop metafield
interface VolumeDiscountRules {
  products: string[]; // Product GIDs
  minQty: number;
  percentOff: number;
}

interface ProductInfo {
  id: string;
  title: string;
  handle: string;
  featuredImage?: { url: string } | null;
}

interface LoaderData {
  config: VolumeDiscountRules | null;
  selectedProducts: ProductInfo[];
  functionId: string | null;
  hasDiscount: boolean;
  discountId: string | null;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  // Get the function ID for our volume-discount function
  const functionsResponse = await admin.graphql(`
    query {
      shopifyFunctions(first: 25) {
        nodes {
          id
          title
          apiType
          app {
            handle
          }
        }
      }
    }
  `);

  const functionsData = await functionsResponse.json();
  // Find our volume-discount function by title or handle
  // It can be product_discounts (legacy) or discounts (unified API)
  const volumeDiscountFunction = functionsData.data?.shopifyFunctions?.nodes?.find(
    (fn: { apiType: string; title: string; app?: { handle: string } }) =>
      (fn.apiType === "product_discounts" || fn.apiType === "discounts") &&
      (fn.title.toLowerCase().includes("volume") || fn.app?.handle?.includes("volume"))
  );

  // Get the shop metafield with volume discount config
  const shopResponse = await admin.graphql(`
    query {
      shop {
        metafield(namespace: "volume_discount", key: "rules") {
          value
        }
      }
    }
  `);

  const shopData = await shopResponse.json();
  const configValue = shopData.data?.shop?.metafield?.value;
  let config: VolumeDiscountRules | null = null;
  let selectedProducts: ProductInfo[] = [];

  if (configValue) {
    try {
      config = JSON.parse(configValue);

      // Fetch product details for selected products
      if (config && config.products && config.products.length > 0) {
        const productIds = config.products.slice(0, 50); // Limit to 50 products
        const productsResponse = await admin.graphql(`
          query GetProducts($ids: [ID!]!) {
            nodes(ids: $ids) {
              ... on Product {
                id
                title
                handle
                featuredImage {
                  url
                }
              }
            }
          }
        `, { variables: { ids: productIds } });

        const productsData = await productsResponse.json();
        selectedProducts = productsData.data?.nodes?.filter((p: ProductInfo | null) => p !== null) || [];
      }
    } catch {
      console.error("Failed to parse volume discount config");
    }
  }

  // Check if we have an existing automatic discount for this function
  let hasDiscount = false;
  let discountId: string | null = null;

  if (volumeDiscountFunction?.id) {
    const discountsResponse = await admin.graphql(`
      query {
        discountNodes(first: 10, query: "type:automatic") {
          nodes {
            id
            discount {
              ... on DiscountAutomaticApp {
                title
                status
              }
            }
          }
        }
      }
    `);

    const discountsData = await discountsResponse.json();
    const existingDiscount = discountsData.data?.discountNodes?.nodes?.find(
      (node: { discount: { title?: string } }) =>
        node.discount?.title?.toLowerCase().includes("volume")
    );

    if (existingDiscount) {
      hasDiscount = true;
      discountId = existingDiscount.id;
    }
  }

  return {
    config,
    selectedProducts,
    functionId: volumeDiscountFunction?.id || null,
    hasDiscount,
    discountId,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const actionType = formData.get("action");

  if (actionType === "save") {
    const productIds = formData.get("productIds") as string;
    const percentOff = parseInt(formData.get("percentOff") as string, 10);
    const functionId = formData.get("functionId") as string;

    if (!productIds || !percentOff) {
      return { error: "Products and discount percentage are required" };
    }

    const products = JSON.parse(productIds) as string[];
    if (products.length === 0) {
      return { error: "Please select at least one product" };
    }

    const config: VolumeDiscountRules = {
      products,
      minQty: 2, // Fixed at 2 per spec
      percentOff,
    };

    // Get the shop ID first
    const shopResponse = await admin.graphql(`
      query GetShopId {
        shop {
          id
        }
      }
    `);
    const shopData = await shopResponse.json();
    const shopId = shopData.data?.shop?.id;

    console.log("Shop ID fetched:", shopId);

    if (!shopId || shopId === "gid://shopify/Shop") {
      console.error("Invalid shop ID returned:", shopData);
      return { error: "Failed to get valid shop ID" };
    }

    // Save config to shop metafield
    const metafieldResponse = await admin.graphql(
      `#graphql
      mutation SetShopMetafield($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields {
            id
            key
            value
          }
          userErrors {
            field
            message
          }
        }
      }`,
      {
        variables: {
          metafields: [
            {
              ownerId: shopId,
              namespace: "volume_discount",
              key: "rules",
              type: "json",
              value: JSON.stringify(config),
            },
          ],
        },
      }
    );

    const metafieldData = await metafieldResponse.json();
    if (metafieldData.data?.metafieldsSet?.userErrors?.length > 0) {
      return { error: metafieldData.data.metafieldsSet.userErrors[0].message };
    }

    // Create or update the automatic discount if function is available
    if (functionId) {
      // Check if discount already exists
      const discountsResponse = await admin.graphql(`
        query {
          discountNodes(first: 10, query: "type:automatic") {
            nodes {
              id
              discount {
                ... on DiscountAutomaticApp {
                  title
                }
              }
            }
          }
        }
      `);

      const discountsData = await discountsResponse.json();
      const existingDiscount = discountsData.data?.discountNodes?.nodes?.find(
        (node: { discount: { title?: string } }) =>
          node.discount?.title?.toLowerCase().includes("volume")
      );

      if (!existingDiscount) {
        // Create new discount
        await admin.graphql(
          `#graphql
          mutation CreateAutomaticDiscount($discount: DiscountAutomaticAppInput!) {
            discountAutomaticAppCreate(automaticAppDiscount: $discount) {
              automaticAppDiscount {
                discountId
              }
              userErrors {
                field
                message
              }
            }
          }`,
          {
            variables: {
              discount: {
                title: `Volume Discount - Buy 2, get ${percentOff}% off`,
                functionId,
                startsAt: new Date().toISOString(),
                metafields: [
                  {
                    namespace: "$app:volume-discount",
                    key: "function-configuration",
                    type: "json",
                    value: JSON.stringify({
                      quantity: 2,
                      percentage: percentOff,
                      productIds: products
                    }),
                  },
                ],
              },
            },
          }
        );
      } else {
        // Update existing discount metafield
        await admin.graphql(
          `#graphql
          mutation UpdateDiscountMetafield($metafields: [MetafieldsSetInput!]!) {
            metafieldsSet(metafields: $metafields) {
              metafields { id }
              userErrors { field message }
            }
          }`,
          {
            variables: {
              metafields: [
                {
                  ownerId: existingDiscount.id,
                  namespace: "$app:volume-discount",
                  key: "function-configuration",
                  type: "json",
                  value: JSON.stringify({
                    quantity: 2,
                    percentage: percentOff,
                    productIds: products
                  }),
                },
              ],
            },
          }
        );
      }
    }

    return { success: true, saved: true };
  }

  if (actionType === "delete") {
    const discountId = formData.get("discountId") as string;

    // Delete the discount
    if (discountId) {
      await admin.graphql(
        `#graphql
        mutation DeleteDiscount($id: ID!) {
          discountAutomaticDelete(id: $id) {
            deletedAutomaticDiscountId
          }
        }`,
        { variables: { id: discountId } }
      );
    }

    // Get the shop ID first
    const shopResponse = await admin.graphql(`
      query {
        shop {
          id
        }
      }
    `);
    const shopData = await shopResponse.json();
    const shopId = shopData.data?.shop?.id;

    if (!shopId) {
      return { error: "Failed to get shop ID" };
    }

    // Clear the shop metafield
    await admin.graphql(
      `#graphql
      mutation DeleteShopMetafield($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields { id }
        }
      }`,
      {
        variables: {
          metafields: [
            {
              ownerId: shopId,
              namespace: "volume_discount",
              key: "rules",
              type: "json",
              value: JSON.stringify({ products: [], minQty: 2, percentOff: 0 }),
            },
          ],
        },
      }
    );

    return { success: true, deleted: true };
  }

  return { error: "Unknown action" };
};

export default function Index() {
  const { config, selectedProducts, functionId, hasDiscount, discountId } = useLoaderData<LoaderData>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  // Form state - initialize from existing config
  const [products, setProducts] = useState<ProductInfo[]>(selectedProducts);
  const [percentOff, setPercentOff] = useState(config?.percentOff?.toString() || "10");

  const isLoading =
    ["loading", "submitting"].includes(fetcher.state) &&
    fetcher.formMethod === "POST";

  useEffect(() => {
    if (fetcher.data?.success && fetcher.data?.saved) {
      shopify.toast.show("Volume discount saved!");
    } else if (fetcher.data?.deleted) {
      shopify.toast.show("Discount configuration cleared");
      setProducts([]);
      setPercentOff("10");
    } else if (fetcher.data?.error) {
      shopify.toast.show(fetcher.data.error, { isError: true });
    }
  }, [fetcher.data, shopify]);

  // Product picker using Shopify App Bridge
  const handleSelectProducts = useCallback(async () => {
    const selected = await shopify.resourcePicker({
      type: "product",
      multiple: true,
      action: "select",
      selectionIds: products.map((p) => ({ id: p.id })),
    });

    if (selected && selected.length > 0) {
      const newProducts: ProductInfo[] = selected.map((item) => ({
        id: item.id,
        title: item.title,
        handle: item.handle,
        featuredImage: item.images?.[0] ? { url: item.images[0].originalSrc } : null,
      }));
      setProducts(newProducts);
    }
  }, [shopify, products]);

  const handleRemoveProduct = (productId: string) => {
    setProducts(products.filter((p) => p.id !== productId));
  };

  const handleSave = () => {
    if (products.length === 0) {
      shopify.toast.show("Please select at least one product", { isError: true });
      return;
    }

    const productIds = products.map((p) => p.id);
    fetcher.submit(
      {
        action: "save",
        productIds: JSON.stringify(productIds),
        percentOff,
        functionId: functionId || ""
      },
      { method: "POST" }
    );
  };

  const handleClear = () => {
    if (confirm("Are you sure you want to clear the discount configuration?")) {
      fetcher.submit(
        { action: "delete", discountId: discountId || "" },
        { method: "POST" }
      );
    }
  };

  return (
    <s-page heading="Volume Discount Manager">
      <s-button
        slot="primary-action"
        onClick={handleSave}
        variant="primary"
        {...(isLoading ? { loading: true } : {})}
        disabled={products.length === 0}
      >
        Save Configuration
      </s-button>

      {!functionId && (
        <s-banner tone="warning">
          <s-text>
            Run <code>shopify app dev</code> and deploy the app to enable the discount function.
          </s-text>
        </s-banner>
      )}

      {hasDiscount && (
        <s-banner tone="success">
          <s-text>✓ Volume discount is active</s-text>
        </s-banner>
      )}

      <s-section heading="Discount Configuration">
        <s-stack direction="block" gap="large">
          <s-box padding="base" background="subdued" borderRadius="base">
            <s-stack direction="block" gap="base">
              <s-text fontWeight="bold">Minimum Quantity: 2</s-text>
              <s-text tone="subdued">
                Customers must buy 2 or more of a selected product to receive the discount.
              </s-text>
            </s-stack>
          </s-box>

          <s-text-field
            label="Discount Percentage"
            type="number"
            value={percentOff}
            onInput={(e: React.ChangeEvent<HTMLInputElement>) => setPercentOff(e.target.value)}
            min="1"
            max="80"
            suffix="%"
          />
        </s-stack>
      </s-section>

      <s-section heading="Select Products">
        <s-stack direction="block" gap="base">
          <s-button onClick={handleSelectProducts} variant="secondary">
            {products.length > 0 ? "Change Products" : "Select Products"}
          </s-button>

          {products.length > 0 && (
            <s-stack direction="block" gap="tight">
              <s-text fontWeight="bold">{products.length} product(s) selected:</s-text>
              {products.map((product) => (
                <s-box
                  key={product.id}
                  padding="tight"
                  borderWidth="base"
                  borderRadius="base"
                >
                  <s-stack direction="inline" gap="base" align="center">
                    <s-text>{product.title}</s-text>
                    <s-button
                      variant="tertiary"
                      tone="critical"
                      onClick={() => handleRemoveProduct(product.id)}
                    >
                      Remove
                    </s-button>
                  </s-stack>
                </s-box>
              ))}
            </s-stack>
          )}

          {products.length === 0 && (
            <s-box padding="large" background="subdued" borderRadius="base">
              <s-text tone="subdued">No products selected. Click "Select Products" to choose products for the discount.</s-text>
            </s-box>
          )}
        </s-stack>
      </s-section>

      {(config?.products?.length ?? 0) > 0 && (
        <s-section heading="Current Configuration">
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <s-stack direction="block" gap="tight">
              <s-text>
                <strong>Buy 2, get {config?.percentOff}% off</strong>
              </s-text>
              <s-text tone="subdued">
                Applied to {config?.products?.length} product(s)
              </s-text>
              <s-button variant="tertiary" tone="critical" onClick={handleClear}>
                Clear Configuration
              </s-button>
            </s-stack>
          </s-box>
        </s-section>
      )}

      <s-section slot="aside" heading="Quick Setup">
        <s-unordered-list>
          <s-list-item>1. Set the discount percentage (1-80%)</s-list-item>
          <s-list-item>2. Select products to include</s-list-item>
          <s-list-item>3. Click "Save Configuration"</s-list-item>
          <s-list-item>4. Add the theme block to your product page</s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Theme Integration">
        <s-paragraph>
          Go to <s-text fontWeight="bold">Online Store → Customize</s-text> and add the
          "Volume Discount" block to your product page to show customers the discount offer.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
