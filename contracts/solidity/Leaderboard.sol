// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

library Leaderboard {
    struct Board {
        address[] heap;
        mapping(address => uint256) index;
        mapping(address => uint256) order;
    }

    function add(Board storage board, address player) internal {
        uint256 position = board.heap.length;
        board.index[player] = position;
        board.order[player] = position;
        board.heap.push(player);
    }

    function update(Board storage board, mapping(address => uint32) storage score, address player) internal {
        uint256 current = board.index[player];
        while (current > 0) {
            uint256 parent = (current - 1) / 2;
            if (!_ahead(board, score, current, parent)) break;
            _swap(board, current, parent);
            current = parent;
        }

        uint256 length = board.heap.length;
        while (2 * current + 1 < length) {
            uint256 child = 2 * current + 1;
            if (child + 1 < length && _ahead(board, score, child + 1, child)) ++child;
            if (!_ahead(board, score, child, current)) break;
            _swap(board, child, current);
            current = child;
        }
    }

    function topTen(Board storage board, mapping(address => uint32) storage score)
        internal view returns (address[10] memory players, uint32[10] memory scores)
    {
        uint256 length = board.heap.length;
        if (length == 0) return (players, scores);

        // Each selected node exposes at most two children. The frontier needs at most 11 slots.
        uint256[11] memory frontier;
        uint256 count = 1;
        for (uint256 rank; rank < 10 && count != 0; ++rank) {
            uint256 best;
            for (uint256 i = 1; i < count; ++i) {
                if (_ahead(board, score, frontier[i], frontier[best])) best = i;
            }
            uint256 position = frontier[best];
            address player = board.heap[position];
            players[rank] = player;
            scores[rank] = score[player];
            frontier[best] = frontier[--count];
            uint256 left = 2 * position + 1;
            if (left < length) frontier[count++] = left;
            if (left + 1 < length) frontier[count++] = left + 1;
        }
    }

    function _ahead(Board storage board, mapping(address => uint32) storage score, uint256 a, uint256 b)
        private view returns (bool)
    {
        address first = board.heap[a];
        address second = board.heap[b];
        if (score[first] != score[second]) return score[first] > score[second];
        return board.order[first] < board.order[second];
    }

    function _swap(Board storage board, uint256 a, uint256 b) private {
        address first = board.heap[a];
        address second = board.heap[b];
        board.heap[a] = second;
        board.heap[b] = first;
        board.index[first] = b;
        board.index[second] = a;
    }
}
