package app.theremainder.mobile

fun main() {
    check(Policy.offset(400,160,8,0) == 8)
    check(Policy.offset(400,160,8,200) == 120)
    check(Policy.offset(400,160,8,400) == 232)
    val start = 1380L * 60000
    val end = 1440L * 60000
    check(Policy.shouldRing(start,start,end,0,false,1))
    check(!Policy.shouldRing(start,start,end,0,true,1))
    check(!Policy.shouldRing(start,start,end,0,false,0))
    for (n in listOf(5L,10L,15L)) {
        val snooze = Policy.nextRing(start,n,end)
        check(!Policy.shouldRing(snooze-1,start,end,snooze,false,2))
        check(Policy.shouldRing(snooze,start,end,snooze,false,2))
    }
    check(Policy.nextRing(end-1000,15,end)==end)
    check(!Policy.shouldRing(end,start,end,0,false,1))
    val noon=720L*60000
    val evening=1080L*60000
    for(m in 0 until 1440) {
        val now=m*60000L+59999
        check(Policy.checkSlot(now)==m*60000L)
        val expected=when {
            m<720 -> 0
            m<1080 -> 720
            m<1380 -> m/30*30
            else -> m/5*5
        }
        check(Policy.noticeSlot(now,noon,evening,start)==expected*60000L)
    }
    println("Android policy checks passed")
}
