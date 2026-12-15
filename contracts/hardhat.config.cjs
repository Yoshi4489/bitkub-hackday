const { subtask } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");

subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(async ({ solcVersion }, _, runSuper) => {
  if (solcVersion !== "0.8.24") return runSuper();
  return {
    compilerPath: require.resolve("solc/soljson.js"),
    isSolcJs: true,
    version: solcVersion,
    longVersion: require("solc").version(),
  };
});

module.exports = {
  paths: { sources: "./solidity" },
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "istanbul" },
  },
  networks: {
    hardhat: { hardfork: "istanbul", chainId: Number(process.env.HARDHAT_CHAIN_ID || 31337) }, // set HARDHAT_CHAIN_ID=25925 to rehearse the testnet scripts on a local node
    kubLocal: { chainId: 25925, url: "http://127.0.0.1:8545" },
    kubTestnet: { chainId: 25925, url: process.env.KUB_TESTNET_RPC_URL || "https://rpc-testnet.bitkubchain.io" },
    kubMainnet: { chainId: 96, url: process.env.KUB_RPC_URL || "https://rpc.bitkubchain.io" },
  },
};
