$ErrorActionPreference='Stop'
$gradleHome=if($env:GRADLE_USER_HOME){$env:GRADLE_USER_HOME}else{Join-Path $HOME '.gradle'}
$compiler=Get-ChildItem (Join-Path $gradleHome 'wrapper/dists/gradle-9.3.1-bin') -Filter "kotlin-compiler-embeddable-*.jar" -Recurse | Select-Object -First 1
if(!$compiler){ throw "Run the Android wrapper first" }
$lib=$compiler.DirectoryName
$runtime=(Get-ChildItem $lib -Filter 'kotlin-stdlib-*.jar' | Select-Object -First 1).FullName
New-Item .tmp -ItemType Directory -Force | Out-Null
$compilerClasspath=Join-Path $lib '*'
java -cp "$compilerClasspath" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$runtime" -d .tmp/policy.jar apps/mobile/android/app/src/main/java/app/theremainder/mobile/Policy.kt tests/PolicyTest.kt
if($LASTEXITCODE){throw "Compiler failed"}
java -cp ".tmp/policy.jar$([System.IO.Path]::PathSeparator)$runtime" app.theremainder.mobile.PolicyTestKt
if($LASTEXITCODE){throw "Policy test failed"}
