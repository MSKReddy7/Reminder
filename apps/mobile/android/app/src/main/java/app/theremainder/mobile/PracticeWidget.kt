package app.theremainder.mobile

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import org.json.JSONObject

class PracticeWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val snapshot = JSONObject(state(context).getString("snapshot","{}")!!)
        if(snapshot.has("goals")) reconcile(context.applicationContext)
        else render(context,0,0)
    }

    companion object {
        fun render(context: Context, completed: Int, total: Int) {
            val views = RemoteViews(context.packageName,R.layout.practice_widget)
            views.setTextViewText(R.id.summary, if(total==0) "Add a goal" else "$completed of $total complete")
            views.setProgressBar(R.id.progress,maxOf(total,1),completed,false)
            views.setOnClickPendingIntent(R.id.widget_root,home(context))
            AppWidgetManager.getInstance(context).updateAppWidget(ComponentName(context,PracticeWidget::class.java),views)
        }
    }
}
