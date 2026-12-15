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
    hardhat: { hardfork: "istanbul" },
    kubTestnet: { chainId: 25925, url: process.env.KUB_TESTNET_RPC_URL || "https://rpc-testnet.bitkubchain.io" },
    kubMainnet: { chainId: 96, url: process.env.KUB_RPC_URL || "https://rpc.bitkubchain.io" },
  },
};
