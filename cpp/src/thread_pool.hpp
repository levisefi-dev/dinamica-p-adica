#pragma once

#include <algorithm>
#include <cstddef>

#ifdef __EMSCRIPTEN__

namespace qp {

// En WebAssembly (sin SharedArrayBuffer / COOP-COEP) ejecutamos directamente en el hilo actual
// para mantener compatibilidad total con GitHub Pages y doble clic en index.html.
class ThreadPool {
public:
    explicit ThreadPool(unsigned = 0) {}
    ThreadPool(const ThreadPool&) = delete;
    ThreadPool& operator=(const ThreadPool&) = delete;

    unsigned size() const noexcept { return 1; }

    template <typename Fn>
    void parallel_for_range(std::size_t count, Fn&& fn) {
        if (count == 0) return;
        fn(0, count);
    }
};

} // namespace qp

#else

#include <atomic>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <thread>
#include <vector>

namespace qp {

// Pool persistente de hilos para evitar costo de crear/destruir hilos en cada iteración.
class ThreadPool {
public:
    explicit ThreadPool(unsigned requested_threads = 0) {
        unsigned n = requested_threads;
        if (n == 0) {
            n = std::thread::hardware_concurrency();
            if (n == 0) n = 4;
        }
        num_threads_ = n;
        // Creamos n - 1 trabajadores adicionales; el hilo llamante ejecuta el último bloque.
        workers_.reserve(n > 1 ? n - 1 : 0);
        for (unsigned i = 1; i < n; ++i) {
            workers_.emplace_back([this]() { worker_loop(); });
        }
    }

    ~ThreadPool() {
        {
            std::lock_guard<std::mutex> lock(mtx_);
            stop_ = true;
            ++epoch_;
        }
        cv_work_.notify_all();
        for (auto& t : workers_) {
            if (t.joinable()) t.join();
        }
    }

    ThreadPool(const ThreadPool&) = delete;
    ThreadPool& operator=(const ThreadPool&) = delete;

    unsigned size() const noexcept { return num_threads_; }

    // Ejecuta fn(begin, end) sobre bloques contiguos de [0, count).
    template <typename Fn>
    void parallel_for_range(std::size_t count, Fn&& fn) {
        if (count == 0) return;
        const std::size_t min_chunk = 256;
        if (num_threads_ <= 1 || count <= min_chunk) {
            fn(0, count);
            return;
        }

        const std::size_t max_tasks = std::min<std::size_t>(num_threads_, (count + min_chunk - 1) / min_chunk);
        const std::size_t chunk = (count + max_tasks - 1) / max_tasks;
        const std::size_t num_workers = max_tasks - 1;

        std::function<void(std::size_t, std::size_t)> job = [&](std::size_t b, std::size_t e) { fn(b, e); };
        {
            std::lock_guard<std::mutex> lock(mtx_);
            current_job_ = &job;
            job_count_ = count;
            job_chunk_ = chunk;
            next_block_.store(0, std::memory_order_relaxed);
            remaining_workers_.store(static_cast<int>(num_workers), std::memory_order_relaxed);
            active_tasks_.store(static_cast<int>(max_tasks), std::memory_order_relaxed);
            ++epoch_;
        }
        cv_work_.notify_all();

        // El hilo llamante también procesa bloques.
        run_blocks();

        // Esperar a que todos los trabajadores terminen esta época.
        std::unique_lock<std::mutex> lock(done_mtx_);
        cv_done_.wait(lock, [this]() { return active_tasks_.load(std::memory_order_acquire) == 0; });
    }

private:
    void run_blocks() {
        const std::size_t total = job_count_;
        const std::size_t chunk = job_chunk_;
        auto* fn = current_job_;
        while (true) {
            const std::size_t idx = next_block_.fetch_add(1, std::memory_order_relaxed);
            const std::size_t begin = idx * chunk;
            if (begin >= total) break;
            const std::size_t end = std::min(begin + chunk, total);
            (*fn)(begin, end);
        }
        if (active_tasks_.fetch_sub(1, std::memory_order_release) == 1) {
            std::lock_guard<std::mutex> lock(done_mtx_);
            cv_done_.notify_one();
        }
    }

    void worker_loop() {
        std::uint64_t seen_epoch = 0;
        while (true) {
            {
                std::unique_lock<std::mutex> lock(mtx_);
                cv_work_.wait(lock, [this, seen_epoch]() { return stop_ || epoch_ != seen_epoch; });
                if (stop_) return;
                seen_epoch = epoch_;
            }
            if (remaining_workers_.fetch_sub(1, std::memory_order_relaxed) > 0) {
                run_blocks();
            }
        }
    }

    unsigned num_threads_ = 1;
    std::vector<std::thread> workers_;

    std::mutex mtx_;
    std::condition_variable cv_work_;
    std::mutex done_mtx_;
    std::condition_variable cv_done_;

    bool stop_ = false;
    std::uint64_t epoch_ = 0;
    std::function<void(std::size_t, std::size_t)>* current_job_ = nullptr;
    std::size_t job_count_ = 0;
    std::size_t job_chunk_ = 1;
    std::atomic<std::size_t> next_block_{0};
    std::atomic<int> remaining_workers_{0};
    std::atomic<int> active_tasks_{0};
};

} // namespace qp

#endif // __EMSCRIPTEN__
