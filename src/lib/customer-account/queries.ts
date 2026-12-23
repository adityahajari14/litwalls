export const GET_CUSTOMER = /* GraphQL */ `
  query GetCustomer {
    customer {
      firstName
      lastName
      emailAddress {
        emailAddress
      }
      phoneNumber {
        phoneNumber
      }
      defaultAddress {
        id
        formatted(withName: true)
      }
      orders(first: 20, sortKey: PROCESSED_AT, reverse: true) {
        nodes {
          id
          name
          processedAt
          cancelledAt
          financialStatus
          fulfillmentStatus
          statusPageUrl
          fulfillments(first: 1, sortKey: CREATED_AT, reverse: true) {
            nodes {
              latestShipmentStatus
            }
          }
          totalPrice {
            amount
            currencyCode
          }
          lineItems(first: 5) {
            nodes {
              title
              quantity
              image {
                url
                altText
              }
            }
          }
        }
      }
    }
  }
`;

const MONEY = /* GraphQL */ `
  fragment Money on MoneyV2 {
    amount
    currencyCode
  }
`;

const ADDRESS = /* GraphQL */ `
  fragment Address on CustomerAddress {
    id
    firstName
    lastName
    company
    address1
    address2
    city
    zoneCode
    province
    territoryCode
    zip
    phoneNumber
    formatted(withName: true)
  }
`;

/** One order of the signed-in customer's. Shopify only returns their own. */
export const GET_ORDER = /* GraphQL */ `
  query GetOrder($id: ID!) {
    order(id: $id) {
      id
      name
      processedAt
      cancelledAt
      financialStatus
      fulfillmentStatus
      statusPageUrl
      subtotal {
        ...Money
      }
      totalShipping {
        ...Money
      }
      totalPrice {
        ...Money
      }
      discountInformation {
        totalDiscounts {
          ...Money
        }
      }
      shippingAddress {
        formatted(withName: true)
      }
      lineItems(first: 100) {
        nodes {
          id
          title
          variantTitle
          quantity
          variantId
          image {
            url
            altText
          }
          totalPrice {
            ...Money
          }
          customAttributes {
            key
            value
          }
        }
      }
      fulfillments(first: 10, sortKey: CREATED_AT, reverse: true) {
        nodes {
          status
          latestShipmentStatus
          estimatedDeliveryAt
          trackingInformation {
            company
            number
            url
          }
        }
      }
    }
  }
  ${MONEY}
`;

export const GET_PROFILE = /* GraphQL */ `
  query GetProfile {
    customer {
      firstName
      lastName
      emailAddress {
        emailAddress
      }
      phoneNumber {
        phoneNumber
      }
      defaultAddress {
        id
      }
      addresses(first: 30) {
        nodes {
          ...Address
        }
      }
    }
  }
  ${ADDRESS}
`;

export const UPDATE_NAME = /* GraphQL */ `
  mutation UpdateName($input: CustomerUpdateInput!) {
    customerUpdate(input: $input) {
      customer {
        firstName
        lastName
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const CREATE_ADDRESS = /* GraphQL */ `
  mutation CreateAddress($address: CustomerAddressInput!, $defaultAddress: Boolean) {
    customerAddressCreate(address: $address, defaultAddress: $defaultAddress) {
      customerAddress {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const UPDATE_ADDRESS = /* GraphQL */ `
  mutation UpdateAddress($addressId: ID!, $address: CustomerAddressInput, $defaultAddress: Boolean) {
    customerAddressUpdate(addressId: $addressId, address: $address, defaultAddress: $defaultAddress) {
      customerAddress {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const DELETE_ADDRESS = /* GraphQL */ `
  mutation DeleteAddress($addressId: ID!) {
    customerAddressDelete(addressId: $addressId) {
      deletedAddressId
      userErrors {
        field
        message
      }
    }
  }
`;
