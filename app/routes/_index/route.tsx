import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Volume Discount App</h1>
        <p className={styles.text}>
          Create "Buy 2, get X% off" volume discounts for your Shopify store.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Automatic Discounts</strong>. Volume discounts are applied
            automatically when customers add 2+ items to cart.
          </li>
          <li>
            <strong>Product Selection</strong>. Choose specific products that
            qualify for volume discounts via the admin UI.
          </li>
          <li>
            <strong>Theme Integration</strong>. Display discount offers on
            product pages with the theme block extension.
          </li>
        </ul>
      </div>
    </div>
  );
}
