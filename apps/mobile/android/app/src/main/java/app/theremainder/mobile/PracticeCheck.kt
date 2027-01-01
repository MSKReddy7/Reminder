package app.theremainder.mobile

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// The worker owns the wake lock and lifetime. No Activity or long-lived service is required.
class PracticeCheck(ctx: Context, params: WorkerParameters) : Worker(ctx, params),
    HeadlessJsTaskEventListener, ReactInstanceEventListener {
    private val main = Handler(Looper.getMainLooper())
    private val host = (applicationContext as MainApplication).reactHost
    private val finished = CountDownLatch(1)
    private var tasks: HeadlessJsTaskContext? = null
    private var taskId = -1

    override fun doWork(): Result {
        main.post {
            if (isStopped) return@post
            runCatching {
                val context = host.currentReactContext
                if (context == null) {
                    host.addReactInstanceEventListener(this)
                    host.start()
                } else onReactContextInitialized(context)
            }.onFailure { finished.countDown() }
        }
        try {
            finished.await(160, TimeUnit.SECONDS)
        } finally {
            main.post {
                host.removeReactInstanceEventListener(this)
                tasks?.removeTaskEventListener(this)
                reconcile(applicationContext)
            }
        }
        return Result.success()
    }

    override fun onReactContextInitialized(context: ReactContext) {
        host.removeReactInstanceEventListener(this)
        if (isStopped || tasks != null || finished.count == 0L) return
        runCatching {
            val manager = HeadlessJsTaskContext.getInstance(context)
            tasks = manager
            manager.addTaskEventListener(this)
            val args = Arguments.createMap().apply { putBoolean("force",inputData.getBoolean("force",false)) }
            taskId = manager.startTask(HeadlessJsTaskConfig("PracticeCheck",args,150000L,true))
        }.onFailure { finished.countDown() }
    }

    override fun onHeadlessJsTaskStart(taskId: Int) = Unit
    override fun onHeadlessJsTaskFinish(taskId: Int) {
        if (this.taskId == taskId) finished.countDown()
    }
}
