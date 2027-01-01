package app.theremainder.mobile

import android.app.NotificationManager
import android.content.*
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.*

// Accessed only on the main looper. Playback belongs to one scheduled occurrence.
internal object ReminderSound {
    private val main=Handler(Looper.getMainLooper())
    private var player:MediaPlayer?=null
    private var vibrator:Vibrator?=null
    private var owner:String?=null
    private var island=false
    private var monitor:Runnable?=null
    private var unregister:(()->Unit)?=null
    val ringingIsland get()=island && owner!=null

    fun stopIsland(){ if(island)stop() }
    fun stopIf(key:String){ if(owner==key)stop() }
    fun stop(){
        monitor?.let { main.removeCallbacks(it) }
        monitor=null
        unregister?.invoke();unregister=null
        owner=null
        island=false
        val old=player
        player=null
        runCatching { old?.release() }
        runCatching { vibrator?.cancel() }
        vibrator=null
    }

    @Suppress("DEPRECATION")
    fun start(context:Context,key:String,onIsland:Boolean,vibrate:Boolean,until:Long){
        stop()
        val c=context.applicationContext
        owner=key
        island=onIsland
        if(onIsland) {
            val unlock=object:BroadcastReceiver(){
                override fun onReceive(context:Context,intent:Intent){
                    if(ringingIsland && DockStateManager.unlocked(c))reconcile(c)
                }
            }
            val filter=IntentFilter(Intent.ACTION_USER_PRESENT).apply {addAction(Intent.ACTION_SCREEN_ON)}
            runCatching {
                androidx.core.content.ContextCompat.registerReceiver(c,unlock,filter,androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED)
                unregister={runCatching { c.unregisterReceiver(unlock) };Unit}
            }
        }
        val nm=c.getSystemService(NotificationManager::class.java)
        val watch=object:Runnable{
            override fun run(){
                if(owner!=key)return
                val left=until-System.currentTimeMillis()
                val present=if(onIsland)true
                    else runCatching { nm.activeNotifications.any { it.id==94 } }.getOrDefault(false)
                if(left<=0 || !present)stop() else main.postDelayed(this,minOf(left,if(onIsland)30000L else 500L))
            }
        }
        monitor=watch
        main.postDelayed(watch,400L)
        val attributes=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        if(vibrate)runCatching {
            val v=c.getSystemService(Vibrator::class.java)
            vibrator=v
            val pattern=longArrayOf(0,350,700)
            if(Build.VERSION.SDK_INT>=26)v.vibrate(VibrationEffect.createWaveform(pattern,0),attributes)
            else v.vibrate(pattern,0,attributes)
        }
        runCatching {
            val sound=MediaPlayer()
            player=sound
            sound.setAudioAttributes(attributes)
            sound.setWakeMode(c,PowerManager.PARTIAL_WAKE_LOCK)
            sound.setDataSource(c,RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            sound.isLooping=true
            sound.setOnPreparedListener { if(player===it)runCatching { it.start() } }
            sound.setOnErrorListener { p,_,_-> if(player===p){player=null;p.release()};true }
            sound.prepareAsync()
        }.onFailure { runCatching { player?.release() };player=null }
    }
}
