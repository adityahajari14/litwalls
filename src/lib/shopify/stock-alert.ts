import "server-only";

import { admin } from "@/lib/shopify/admin";

type UserError = { message: string };

const FIND_OR_CREATE_CUSTOMER = /* GraphQL */ `
  mutation FindOrCreateStockAlertCustomer($email: String!) {
    customerSet(identifier: { email: $email }, input: { email: $email }) {
      customer { id }
      userErrors { message }
    }
  }
`;

const ADD_STOCK_ALERT_TAG = /* GraphQL */ `
  mutation AddStockAlertTag($id: ID!, $tag: String!) {
    tagsAdd(id: $id, tags: [$tag]) {
      userErrors { message }
    }
  }
`;

export async function saveStockAlert(email: string, productHandle: string) {
  const { customerSet } = await admin<{
    customerSet: {
      customer: { id: string } | null;
      userErrors: UserError[];
    };
  }>(FIND_OR_CREATE_CUSTOMER, { email });

  if (!customerSet.customer || customerSet.userErrors.length) {
    throw new Error(customerSet.userErrors[0]?.message ?? "No customer returned by Shopify");
  }

  const { tagsAdd } = await admin<{
    tagsAdd: { userErrors: UserError[] };
  }>(ADD_STOCK_ALERT_TAG, {
    id: customerSet.customer.id,
    tag: `source:back-in-stock:${productHandle}`,
  });

  const error = tagsAdd.userErrors[0];
  if (error) throw new Error(error.message);
}
