# Sample Hardhat 3 Beta Project (`node:test` and `viem`)

This project showcases a Hardhat 3 Beta project using the native Node.js test runner (`node:test`) and the `viem` library for Ethereum interactions.

To learn more about the Hardhat 3 Beta, please visit the [Getting Started guide](https://hardhat.org/docs/getting-started#getting-started-with-hardhat-3). To share your feedback, join our [Hardhat 3 Beta](https://hardhat.org/hardhat3-beta-telegram-group) Telegram group or [open an issue](https://github.com/NomicFoundation/hardhat/issues/new) in our GitHub issue tracker.

## Project Overview

This example project includes:

- A simple Hardhat configuration file.
- Foundry-compatible Solidity unit tests.
- TypeScript integration tests using [`node:test`](nodejs.org/api/test.html), the new Node.js native test runner, and [`viem`](https://viem.sh/).
- Examples demonstrating how to connect to different types of networks, including locally simulating OP mainnet.

## Usage

### Running Tests

To run all the tests in the project, execute the following command:

```shell
npx hardhat test
```

You can also selectively run the Solidity or `node:test` tests:

```shell
npx hardhat test solidity
npx hardhat test nodejs
```

### Make a deployment to Sepolia

This project includes an example Ignition module to deploy the contract. You can deploy this module to a locally simulated chain or to Sepolia.

To run the deployment to a local chain:

```shell
npx hardhat ignition deploy ignition/modules/Counter.ts
```

To run the deployment to Sepolia, you need an account with funds to send the transaction. The provided Hardhat configuration includes a Configuration Variable called `SEPOLIA_PRIVATE_KEY`, which you can use to set the private key of the account you want to use.

You can set the `SEPOLIA_PRIVATE_KEY` variable using the `hardhat-keystore` plugin or by setting it as an environment variable.

To set the `SEPOLIA_PRIVATE_KEY` config variable using `hardhat-keystore`:

```shell
npx hardhat keystore set SEPOLIA_PRIVATE_KEY
```

After setting the variable, you can run the deployment with the Sepolia network:

```shell
npx hardhat ignition deploy --network sepolia ignition/modules/Counter.ts
```

# Contracts Stacks

## Environment Setup

Before running any scripts, you need to set up your environment variables:

1. **Copy the example environment file:**
   ```bash
   cp env.example .env
   ```

2. **Edit the `.env` file with your values:**
   ```bash
   # Required
   BASE_SEPOLIA_PRIVATE_KEY=0xYourPrivateKeyHere
   
   # Optional (for complete sell functionality)
   AUTHORIZER_PRIVATE_KEY=0xYourAuthorizerPrivateKeyHere
   
   # Optional (for granting roles)
   OWNER_PRIVATE_KEY=0xYourOwnerPrivateKeyHere
   AUTHORIZER_ADDRESS=0xYourAuthorizerAddressHere
   ```

3. **Install dependencies:**
   ```bash
   npm install
   ```

## Chip Scripts

The project includes four main scripts for interacting with the USDCChipsGatewayV3 contract:

### 1. Buy Chips Script (`scripts/buy-chips.ts`)

The `scripts/buy-chips.ts` script allows you to buy chips with USDC directly using a private key and RPC endpoint.

### Setup

1. **Configure your `.env` file** (see Environment Setup above)

2. **Run the Script:**
   ```bash
   npx tsx scripts/buy-chips.ts
   ```

### Alternative RPC Providers

You can use different RPC providers:

- **Alchemy:** `https://base-sepolia.g.alchemy.com/v2/YOUR_API_KEY`
- **Infura:** `https://base-sepolia.infura.io/v3/YOUR_PROJECT_ID`
- **Public RPC:** `https://sepolia.base.org`

### Example Usage

```bash
# Run the script (uses .env file automatically)
npx tsx scripts/buy-chips.ts
```

### What the Buy Script Does

1. Connects to the network using your private key and RPC URL
2. Checks current chip exchange rate and fees
3. Mints USDC if needed (for testing)
4. Gets a quote for chip purchase
5. Approves USDC spending
6. Executes the chip purchase
7. Shows transaction summary

### 2. Sell Chips Script (`scripts/sell-chips.ts`)

The `scripts/sell-chips.ts` script demonstrates how to sell chips back to USDC using voucher-based redemption.

### 3. Complete Sell Script (`scripts/sell-chips-complete.ts`)

The `scripts/sell-chips-complete.ts` script provides a complete implementation with actual EIP-712 signing and redemption execution.

#### What the Complete Sell Script Does

1. Connects to the network using your private key and RPC URL
2. Validates that you have an AUTHORIZER_ROLE private key
3. Gets a quote for selling chips back to USDC
4. Creates and signs EIP-712 vouchers
5. Executes the actual redemption transaction
6. Shows transaction confirmation and balance changes

#### Usage for Complete Sell Script

```bash
# Configure your .env file with AUTHORIZER_PRIVATE_KEY
# Then run the complete sell script
npx tsx scripts/sell-chips-complete.ts
```

### 4. Grant Authorizer Role Script (`scripts/grant-authorizer-role.ts`)

The `scripts/grant-authorizer-role.ts` script allows the contract owner to grant AUTHORIZER_ROLE to an address.

#### What the Grant Role Script Does

1. Validates that you are the contract owner
2. Checks if the target address already has the role
3. Grants AUTHORIZER_ROLE to the specified address
4. Verifies the role was granted successfully

#### Usage for Grant Role Script

```bash
# Configure your .env file with OWNER_PRIVATE_KEY and AUTHORIZER_ADDRESS
# Then run the grant role script
npx tsx scripts/grant-authorizer-role.ts
```

#### What the Sell Script Does

1. Connects to the network using your private key and RPC URL
2. Gets a quote for selling chips back to USDC
3. Demonstrates the voucher-based redemption process
4. Shows the EIP-712 data structure needed for authorization
5. Explains how to implement the redemption in production

#### Important Notes for Selling

- **Voucher Required**: Selling chips requires a signed voucher from an `AUTHORIZER_ROLE` address
- **Backend Integration**: In production, you'll need a backend that:
  - Validates user chip balances
  - Signs redemption vouchers with `AUTHORIZER_ROLE` key
  - Debits chip balances from your database
- **Two Redemption Methods**:
  1. **Role-gated**: Only addresses with `REDEEMER_ROLE` can call `redeemChipsForUSDC`
  2. **Voucher-based**: Anyone can call `redeemWithVoucher` with a valid EIP-712 signature

### Prerequisites

Before running the script, make sure you have:

1. **ETH for gas fees**: You need ETH on Base Sepolia to pay for transaction gas fees
   - Get testnet ETH from: https://www.coinbase.com/faucets/base-ethereum-sepolia-faucet
   - Or use other Base Sepolia faucets

2. **Valid private key**: A wallet with some ETH balance

### Security Note

⚠️ **Never commit your private key to version control!** Always use environment variables or secure key management solutions.
